import { authorize } from '@feddit-core/core/authz/authorize';
import { systemPrincipal } from '@feddit-core/core/authz/system';
import { db } from '@feddit-core/core/db/read';
import { claimLine, lineRetryMs, maxLineAttempts, settleLine, type ClaimedLine, type LineEnd } from '@feddit-core/core/home/adds';
import { communityLookup } from '@feddit-core/core/home/list';
import { putOnHome } from '@feddit-core/core/home/service';
import { refusedAsResult } from '@feddit-core/core/identity/result';
import { hostBlocked } from '@feddit-core/core/resolve/blocked';
import { findHeld, removedHere } from '@feddit-core/core/resolve/local';
import type { ResolveError } from '@feddit-core/core/resolve/outcome';
import { errorLine } from '@feddit-core/core/error-line';
import type { Fetcher } from '../actors/document.ts';
import { federationOn } from '../actors/federation-switch.ts';
import { safeFetch } from '../actors/safe-fetch.ts';
import { polite } from '../remote-fetch/polite.ts';
import { resolveLookup } from '../resolve/web.ts';

// The worker's side of adding communities to Home (core home/adds.ts holds the queue). Each address is
// looked up as the resolve page does, under one lookup's allowance (resolve/limit.ts), then the site account
// asks to join the community and it goes on Home, in one transaction with the line's end. A stopped worker
// leaves its line leased; another, or this one after its restart, takes it up when the lease runs out.

/** Servers asked at once; each has one line in hand at a time (claimLine), and its requests are spaced (polite). */
const atOnce = 4;

export type AddRunOptions = {
  fetch?: Fetcher;
  /** Aborted when the worker is stopping: no line is claimed after it, and the ones in hand go back in line. */
  signal?: AbortSignal;
  /** The gap between requests to one host; tests pass 0. */
  gapMs?: number;
  now?: () => Date;
};

/** Works through every line due now, and says how many it handled. Nothing is claimed while federation is off. */
export async function addDue(options: AddRunOptions = {}): Promise<number> {
  const { signal, now = () => new Date() } = options;
  const send = polite(options.fetch ?? safeFetch, options.gapMs);
  const fetch: Fetcher = (url, init) => (signal?.aborted ? Promise.reject(new Error('the worker is stopping')) : send(url, init));
  const next = async (): Promise<ClaimedLine | null> => {
    if (signal?.aborted || !(await federationOn())) return null;
    const claim = await authorize('home.add_claim', await systemPrincipal(db(), 'scheduled'), {});
    if (!claim.ok) throw new Error(`home.add_claim refused: ${claim.reason}`);
    return claimLine(claim.grant, { now: now() });
  };
  let handled = 0;
  const work = async (first: ClaimedLine | null = null) => {
    for (let line = first ?? (await next()); line; line = await next()) {
      handled += 1;
      const end = await addLine(line, fetch, now).catch((error: unknown): LineEnd => {
        console.error(`home: adding a community failed: ${errorLine(error)}`);
        return { outcome: 'failed', reason: 'resolve.failed' };
      });
      // A failure while the worker stops may be the stop's own doing, on the last attempt too: the line is tried again.
      const interrupted = signal?.aborted && end && ('retryAt' in end || end.outcome === 'failed');
      if (end) await settle(line, interrupted ? { retryAt: now(), back: true } : end);
    }
  };
  // One claim finds out whether anything is due; only then is there work for the others.
  const first = await next();
  if (!first) return 0;
  await Promise.all([work(first), ...Array.from({ length: atOnce - 1 }, () => work())]);
  return handled;
}

async function settle(line: ClaimedLine, end: LineEnd): Promise<void> {
  const { addId, position, attempts } = line;
  const decision = await authorize('home.add_settle', await systemPrincipal(db(), 'scheduled'), { addId, position });
  if (!decision.ok) throw new Error(`home.add_settle refused: ${decision.reason}`);
  await settleLine(decision.grant, { attempts, end });
}

/** Finds the line's community and puts it on Home, which ends the line (null); else how it ends. */
async function addLine(line: ClaimedLine, fetch: Fetcher, now: () => Date): Promise<LineEnd | null> {
  // Every attempt that ends is counted by endOf, or given back: this one was left by workers that never ended it.
  if (line.attempts > maxLineAttempts) return { outcome: 'failed', reason: 'home.add_stopped' };
  const lookup = communityLookup(line.address);
  if (!lookup) return { outcome: 'failed', reason: 'home.address_invalid' };
  if (await hostBlocked(lookup.kind === 'handle' ? lookup.host : new URL(lookup.url).host))
    return { outcome: 'failed', reason: 'instance.blocked' };
  let held = await findHeld(lookup);
  if (!held) {
    if (await removedHere(lookup)) return { outcome: 'removed' };
    const found = await resolveLookup(lookup, { fetch });
    if (!found.ok) {
      // `!name@host` whose server answers with a person: the lookup stored them, and refused the sigil.
      const person = lookup.kind === 'handle' && found.error === 'peer.invalid' && (await findHeld({ ...lookup, sigil: '@' }));
      return person ? { outcome: 'not_community' } : endOf(found.error, line.attempts, now());
    }
    held = found.found;
  }
  if (held.kind !== 'community') return { outcome: 'not_community' };
  const { id: communityId, local } = held.actor;
  if (local) return { outcome: 'already', communityId };
  if (!line.requestedBy) return { outcome: 'failed', reason: 'auth.admin_required' };
  // As the admin who asked, whose rights are read again now.
  const decision = await authorize('home.put', { kind: 'local', actorId: line.requestedBy, siteRole: 'admin' }, { communityId });
  const put = decision.ok ? await refusedAsResult(() => putOnHome(decision.grant, { line })) : decision;
  if (put.ok) return null;
  if (put.reason === 'community.removed') return { outcome: 'removed' };
  if (put.reason === 'community.deleted') return { outcome: 'not_found' };
  return { outcome: 'failed', reason: put.reason };
}

/** What a lookup's failure makes of a line. */
function endOf(error: ResolveError, attempts: number, now: Date): LineEnd {
  switch (error) {
    case 'target.not_found':
    case 'target.gone':
      return { outcome: 'not_found' };
    case 'target.removed':
      return { outcome: 'removed' };
    // Only a post or a comment is refused for these.
    case 'object.unsupported':
    case 'object.unvouched':
    case 'content.nsfw_rejected':
      return { outcome: 'not_community' };
    case 'peer.unreachable': {
      const wait = lineRetryMs[attempts - 1];
      return wait === undefined ? { outcome: 'failed', reason: error } : { retryAt: new Date(now.getTime() + wait), reason: error };
    }
    // The switch went off meanwhile: the line waits for it.
    case 'resolve.paused':
      return { retryAt: now, back: true };
    case 'input.invalid':
      return { outcome: 'failed', reason: 'home.address_invalid' };
    case 'generic':
      return { outcome: 'failed', reason: 'resolve.failed' };
    default:
      return { outcome: 'failed', reason: error };
  }
}
