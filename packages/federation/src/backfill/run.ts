import { setTimeout } from 'node:timers/promises';
import { authorize } from '@feddit-core/core/authz/authorize';
import { systemPrincipal } from '@feddit-core/core/authz/system';
import { isRemoved } from '@feddit-core/core/communities/removal';
import { db } from '@feddit-core/core/db/read';
import { actors } from '@feddit-core/core/db/tables/actors';
import { comments as commentRows, posts as postRows } from '@feddit-core/core/db/tables/content';
import { instances } from '@feddit-core/core/db/tables/instances';
import {
  backfillLimits,
  claimBackfill,
  maxBackfillAttempts,
  raiseVoteTotals,
  retryWaitMs,
  settleBackfill,
  type BackfillLimits,
  type BackfillResult,
  type ClaimedBackfill,
} from '@feddit-core/core/remote/backfill';
import { hostBlocked } from '@feddit-core/core/resolve/blocked';
import { withoutNul } from '@feddit-core/core/storable';
import type { SystemPrincipal } from '@feddit-core/schema/authz';
import { and, eq, inArray } from 'drizzle-orm';
import { FetchFailure, type Fetcher } from '../actors/document.ts';
import { federationOn } from '../actors/federation-switch.ts';
import { BlockedDestinationError, safeFetch } from '../actors/safe-fetch.ts';
import { requeueSkippedForAll } from '../inbound/queue.ts';
import type { JsonObject } from '../mapping/json.ts';
import { refreshRemoteActor } from '../remote-fetch/actor.ts';
import { readCollection, type CollectionItem } from '../remote-fetch/collection.ts';
import { isTransient, readObject, storeObject, type ObjectOutcome, type Vouch } from '../remote-fetch/object.ts';
import { polite } from '../remote-fetch/polite.ts';
import { remoteTtls } from '../remote-fetch/ttl.ts';
import { communityListing, isObjectId, type ListedComment, type ListedPost } from './listing.ts';

// The backfill of a followed remote community. We joined late, so the community's earlier posts
// are unknown here and activities about them (a vote on a post from last month, an edit, a
// moderator's lock) were skipped with `target.missing`. This reads what the community offers:
//
// - its posts, from the featured and outbox collections: Lemmy 0.19.21 and PieFed 1.8.11 serve
//   both on the community actor. Lemmy's outbox is the Create activities of its 50 newest
//   posts, its featured the pinned Pages.
// - the vote totals of its posts and comments, and which comments exist, from the public
//   listing both of them have beside ActivityPub (listing.ts). A comment is then read from its
//   own server like any other object. No collection of theirs offers either.
// - where there is no listing we can read, the comments of a post that offers a `context`
//   (FEP-7888) or `replies` collection.
//
// Each object is stored through the mutations the inbound handlers use, authorized as its
// author under the community's vouching (remote-fetch/object.ts). What was published before the
// community was joined is news to nobody here, so nobody is told of it. The activities skipped
// for want of what a run stores go back in line together, when it ends. Fetches go one at a
// time to a host, with a gap (remote-fetch/polite.ts).
//
// The first run stores the posts and their totals, then makes way, once, for the other
// communities' posts; the comments are the later runs'. A run that is out of time or requests is
// carried on by another, and one that met a server that was down or asked for less is tried
// again after a wait. All of them count: a join gets so many runs, posts, comments and requests
// (`backfillLimits`) and no more, whatever its community keeps coming up with. What is stored is
// not asked for again, nor what was refused, and a host that keeps refusing is left alone.

const isObject = (value: unknown): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);
const originOf = (url: string) => new URL(url).origin;

/**
 * `more`: it stored something and another run is to carry it on, at once or after `waitMs`.
 * `stopped`: the worker is stopping, which costs the backfill no run.
 */
export type BackfillReport = {
  outcome: 'done' | 'failed' | 'retry' | 'more' | 'stopped';
  posts: number;
  comments: number;
  note: string | null;
  waitMs?: number;
};

/** `envelopes`: the Create, Update and Announce activities the object was unwrapped from, outermost first. */
type Entry = { id: string; embedded: JsonObject | null; envelopes: readonly JsonObject[] };
const contentTypes = new Set(['Page', 'Article', 'Video', 'Note']);

/**
 * What a collection item points at: the object in a Create, Update or Announce, a bare object,
 * or an IRI. The activities around it are kept, since storeObject holds each to the visibility
 * rule (a followers-only Create of a Page that names Public is not public).
 */
function entryOf(item: unknown, envelopes: readonly JsonObject[] = []): Entry | null {
  if (typeof item === 'string') return isObjectId(item) ? { id: item, embedded: null, envelopes } : null;
  if (!isObject(item)) return null;
  if (item.type === 'Create' || item.type === 'Announce' || item.type === 'Update') return entryOf(item.object, [...envelopes, item]);
  if (typeof item.id === 'string' && isObjectId(item.id) && typeof item.type === 'string' && contentTypes.has(item.type)) {
    return { id: item.id, embedded: item, envelopes };
  }
  return null;
}

/** The collection a post offers its comments in: FEP-7888's `context`, else `replies`. Neither is a link to the post itself. */
function offeredCollection(post: unknown): string | JsonObject | null {
  if (!isObject(post)) return null;
  for (const key of ['context', 'replies']) {
    const value = post[key];
    if (typeof value === 'string' && value !== post.id && URL.canParse(value)) return value;
    if (isObject(value) && String(value.type).includes('Collection')) return value;
  }
  return null;
}

/** What says that a host served the wrong thing, or nothing; every other refusal is by a rule of this site (NSFW, a ban, a lock). */
const isHostsDoing = (outcome: ObjectOutcome) =>
  outcome.status === 'gone' ||
  (outcome.status === 'refused' && /^(object\.|parent\.|community\.mismatch$|actor\.unresolvable$)/.test(outcome.reason));

export type BackfillOptions = {
  fetch?: Fetcher;
  /** Aborted when the worker is stopping: the run ends where it is, to be taken up again. */
  signal?: AbortSignal;
  limits?: BackfillLimits;
  /** The gap between requests to one host, listing pages included; tests pass 0. */
  gapMs?: number;
  /** The clock the lease and the time limit are read against (tests). */
  now?: () => Date;
};

/**
 * What each unfinished backfill was refused, or told is gone, and how often by which host, so
 * that its next runs do not ask for it again. In this process only: after a restart it is asked
 * for once more, within the runs the join has left.
 */
const refusals = new Map<string, { ids: Set<string>; hosts: Map<string, number> }>();

/**
 * Runs one claimed backfill and says how it ended; the caller settles it. Never throws for a
 * peer's behaviour (down, slow, malformed): that is a retry, a failure or a note. `stored`
 * takes the ids it stores; what is left on it when the run ends is the caller's to requeue.
 */
async function runBackfill(claimed: ClaimedBackfill, options: BackfillOptions, stored: string[]): Promise<BackfillReport> {
  // Nothing would be stored (post.create refuses), so nothing is asked for. It ends as failed, so joining it again once it is restored queues another.
  if (await isRemoved(claimed.communityId)) return { outcome: 'failed', posts: 0, comments: 0, note: 'the community is removed here' };
  if (await hostBlocked(new URL(claimed.apId).host))
    return { outcome: 'failed', posts: 0, comments: 0, note: 'its server is blocked here' };
  const limits = options.limits ?? backfillLimits;
  const base = options.fetch ?? safeFetch;
  const clock = options.now ?? (() => new Date());
  // The run settles under the claim it holds, and the claim is only good for its lease: it makes
  // no request in the last `settleMarginMs` of it, so a long backfill ends (keeping what it
  // stored) before another worker can take the row over.
  const stopAt = claimed.leaseUntil.getTime() - limits.settleMarginMs;
  const budget = { used: 0, spent: false, timedOut: false };
  const blocked = new Map<string, boolean>();
  /** Failures in a row, by host, and the hosts that answered 429. */
  const failures = new Map<string, number>();
  const limited = new Set<string>();
  const counted: Fetcher = async (url, init) => {
    const { host } = new URL(url);
    if (options.signal?.aborted) throw new Error('the worker is stopping');
    if (clock().getTime() >= stopAt) {
      budget.spent = budget.timedOut = true;
      throw new Error('the backfill ran out of time');
    }
    if (budget.used >= limits.requests) {
      budget.spent = true;
      throw new Error('the backfill request budget is spent');
    }
    if (!blocked.has(host)) blocked.set(host, await hostBlocked(host));
    if (blocked.get(host)) throw new BlockedDestinationError(`${host} is blocked here`);
    if (limited.has(host) || (failures.get(host) ?? 0) >= limits.hostFailures) throw new Error(`${host} is left alone for now`);
    budget.used += 1;
    const failed = () => failures.set(host, (failures.get(host) ?? 0) + 1);
    try {
      const response = await base(url, init);
      if (response.status === 429) limited.add(host);
      if (response.status >= 500) failed();
      else failures.delete(host);
      return response;
    } catch (error) {
      failed();
      throw error;
    }
  };
  const fetch = polite(counted, options.gapMs ?? remoteTtls.politeGapMs);

  const standing = await refreshRemoteActor(claimed.apId, { fetch });
  if (standing === 'deleted') return { outcome: 'done', posts: 0, comments: 0, note: 'the community is gone (410 or a Tombstone)' };
  if (standing === 'unreachable') return { outcome: 'retry', posts: 0, comments: 0, note: 'the community could not be reached' };
  if (standing === 'refused') return { outcome: 'failed', posts: 0, comments: 0, note: 'the community document could not be read' };

  // The refresh may have changed where its collections are.
  const [community] = await db()
    .select({
      id: actors.id,
      apId: actors.apId,
      name: actors.name,
      outboxUrl: actors.outboxUrl,
      featuredUrl: actors.featuredUrl,
      deletedAt: actors.deletedAt,
      software: instances.software,
    })
    .from(actors)
    .innerJoin(instances, eq(instances.id, actors.instanceId))
    .where(eq(actors.id, claimed.communityId));
  if (!community || community.deletedAt) return { outcome: 'done', posts: 0, comments: 0, note: 'the community is gone' };
  if (!community.outboxUrl && !community.featuredUrl)
    return { outcome: 'done', posts: 0, comments: 0, note: 'the community serves no collections' };

  const listing = communityListing(community, polite(counted, options.gapMs ?? remoteTtls.listingGapMs));
  const refusedBefore = refusals.get(community.id) ?? { ids: new Set(), hosts: new Map() };
  refusals.set(community.id, refusedBefore);
  const backfill = { since: claimed.queuedAt, stored };
  const notes: string[] = [];
  let posts = 0;
  let comments = 0;
  let unreachable = 0;
  const seen = new Set<string>();
  const vouch = (collectionUrl: string): Vouch => ({ community, announceApId: collectionUrl });
  const communityOrigin = originOf(community.apId);

  /** readObject, but for a host that has refused us too often. */
  const ask = async (apId: string): ReturnType<typeof readObject> =>
    (refusedBefore.hosts.get(new URL(apId).host) ?? 0) >= limits.hostRefusals
      ? { status: 'refused', apId, reason: 'host.left_alone' }
      : readObject(apId, fetch);

  type Loaded = { json: unknown; /** The origin that actually served these bytes. */ origin: string };

  /**
   * An object's document: the one embedded in the collection page that listed it when its id is
   * on the origin that served that page (`carrier`, read off the page by readCollection), else
   * read from where it lives. Either way its id is the entry's (readObject checks that for a
   * fetched one), and `origin` is where the bytes came from.
   */
  async function load(entry: Entry, carrier: string): Promise<Loaded | ObjectOutcome> {
    if (entry.embedded && originOf(entry.id) === carrier) {
      return entry.embedded.id === entry.id
        ? { json: entry.embedded, origin: carrier }
        : { status: 'refused', apId: entry.id, reason: 'object.id_mismatch' };
    }
    const read = await ask(entry.id);
    return 'json' in read ? { json: read.json, origin: originOf(read.served) } : read;
  }

  const interrupted = () => budget.spent || options.signal?.aborted === true;

  /** Keeps count of how asking for (or storing) the object at `asked` went. */
  const tally = (asked: string, outcome: ObjectOutcome) => {
    if (outcome.status === 'unreachable' && !interrupted()) unreachable += 1;
    if (outcome.status === 'refused' || outcome.status === 'gone') refusedBefore.ids.add(asked);
    const { origin, host } = new URL(asked);
    if (origin === communityOrigin) return;
    const count = refusedBefore.hosts.get(host) ?? 0;
    if (isHostsDoing(outcome)) refusedBefore.hosts.set(host, count + 1);
    else if (outcome.status === 'stored' && count > 0 && count < limits.hostRefusals) refusedBefore.hosts.set(host, count - 1);
  };

  /** The posts among `apIds` held in this community, ours aside. */
  const heldPosts = (apIds: string[]) =>
    db()
      .select({
        id: postRows.id,
        apId: postRows.apId,
        publishedAt: postRows.publishedAt,
        deletedAt: postRows.deletedAt,
        removedAt: postRows.removedAt,
        locked: postRows.locked,
      })
      .from(postRows)
      .where(and(inArray(postRows.apId, apIds), eq(postRows.communityId, community.id), eq(postRows.local, false)));

  /** Raises our totals of the listed objects we hold to the listed ones, and says how many those are. */
  async function raiseTotals(kind: 'post' | 'comment', objects: readonly (ListedPost | ListedComment)[]): Promise<number> {
    const totals = objects.flatMap(({ apId, totals }) => (totals ? [{ apId, ...totals }] : []));
    if (totals.length === 0) return 0;
    const decision = await authorize('remote.backfill_tally', await systemPrincipal(db(), 'scheduled'), {
      communityId: claimed.communityId,
    });
    if (!decision.ok) throw new Error(`remote.backfill_tally refused: ${decision.reason}`);
    return (await raiseVoteTotals(decision.grant, { kind, totals })).held;
  }

  /**
   * The comments a stored post offers in its `context` or `replies` collection. The post's
   * author controls that collection, so it is trusted for nothing but comments on that post:
   * the post was listed by the community's own collection (the evidence that it belongs here),
   * the collection, its `first` page and every page read are on the origin that served the post
   * or the community's, and a comment is stored only once what it replies to is the post or a
   * comment already stored from the collection. A comment embedded in a page counts as served
   * by its own origin only when that origin served the page. Pages and replies to anything else
   * are refused, and every comment stored counts against the caps.
   */
  async function backfillComments(postJson: unknown, postApId: string, via: Vouch, postOrigin: string) {
    const source = offeredCollection(postJson);
    if (!source) return;
    const room = Math.min(limits.commentsPerPost, limits.comments - claimed.comments - comments);
    if (room <= 0) return;
    const [post] = await db().select({ id: postRows.id }).from(postRows).where(eq(postRows.apId, postApId));
    if (!post) return;
    let items: CollectionItem[];
    try {
      items = await readCollection(
        source,
        fetch,
        { pages: limits.collectionPages, items: room },
        { origins: [postOrigin, communityOrigin], servedFrom: postOrigin },
      );
    } catch (error) {
      if (!(error instanceof FetchFailure)) throw error;
      notes.push(`comments of ${postApId}: ${error.message}`);
      return;
    }
    const waiting: { id: string; parent: string; json: unknown; envelopes: readonly JsonObject[] }[] = [];
    for (const { item, origin } of items) {
      const entry = entryOf(item);
      if (!entry || interrupted()) continue;
      const loaded = await load(entry, origin);
      if (!('json' in loaded)) {
        tally(entry.id, loaded);
        continue;
      }
      const parent = isObject(loaded.json) ? loaded.json.inReplyTo : undefined;
      if (typeof parent === 'string') waiting.push({ id: entry.id, parent, json: loaded.json, envelopes: entry.envelopes });
    }
    // Thread order, whatever order the collection lists them in.
    const placed = new Set([postApId]);
    for (let progress = true; progress && waiting.length > 0;) {
      progress = false;
      for (const next of waiting.filter((comment) => placed.has(comment.parent))) {
        waiting.splice(waiting.indexOf(next), 1);
        progress = true;
        if (interrupted()) continue;
        const outcome = await storeObject(next.json, via, {
          fetch,
          depth: 0,
          confine: { kind: 'comment', postId: post.id },
          envelopes: next.envelopes,
          backfill,
        });
        tally(next.id, outcome);
        if (outcome.status !== 'stored') continue;
        placed.add(next.id);
        if (outcome.created) comments += 1;
      }
    }
  }

  /**
   * The comments the community's listing names on `posts` (ap_id to id), each read from its own
   * server. They are taken in the order the community's server got them, parents first, and one
   * whose parent we do not hold is not asked for: it could not be placed. False when the listing
   * could not be read at all.
   */
  async function backfillListed(url: string, pages: AsyncGenerator<ListedComment[]>, posts: Map<string, string>, since: Date) {
    const byId = new Map<number, ListedComment>();
    try {
      let read = 0;
      for await (const page of pages) {
        const before = byId.size;
        for (const comment of page) byId.set(comment.id, comment);
        const last = page.at(-1);
        if (byId.size === before || byId.size >= limits.comments || ++read >= limits.listingPages) break;
        if (last && last.publishedAt < since) break;
      }
    } catch (error) {
      if (!(error instanceof FetchFailure)) throw error;
      cutOff ||= isTransient(error);
      if (!budget.spent) notes.push(`comment listing: ${error.message}`);
      if (byId.size === 0) return false;
    }
    const newest = [...byId.values()].slice(0, limits.comments);
    const held = new Set(
      newest.length === 0
        ? []
        : (
            await db()
              .select({ apId: commentRows.apId })
              .from(commentRows)
              .where(
                inArray(
                  commentRows.apId,
                  newest.map(({ apId }) => apId),
                ),
              )
          ).map(({ apId }) => apId),
    );
    const taken = new Map<string, number>();
    for (const comment of [...newest].sort((a, b) => a.id - b.id)) {
      if (interrupted()) break;
      if (claimed.comments + comments >= limits.comments) {
        notes.push(`stopped at ${limits.comments} comments`);
        break;
      }
      const postId = posts.get(comment.postApId);
      const ofPost = taken.get(comment.postApId) ?? 0;
      if (!postId || ofPost >= limits.commentsPerPost) continue;
      if (!held.has(comment.apId)) {
        const parent = comment.parentId === null ? null : byId.get(comment.parentId);
        const placeable = parent === null || (parent !== undefined && held.has(parent.apId));
        if (comment.gone || !placeable || refusedBefore.ids.has(comment.apId)) continue;
        const read = await ask(comment.apId);
        const outcome =
          'json' in read
            ? await storeObject(read.json, vouch(url), { fetch, depth: 0, confine: { kind: 'comment', postId }, backfill })
            : read;
        tally(comment.apId, outcome);
        if (outcome.status !== 'stored') continue;
        held.add(comment.apId);
        if (outcome.created) comments += 1;
      }
      taken.set(comment.postApId, ofPost + 1);
    }
    // Before the totals, to leave the inbox job the best chance to apply the votes that waited first (raiseVoteTotals on the drift when it does not).
    await requeueSkippedForAll(stored);
    for (let from = 0; from < newest.length; from += 100) totals.comments += await raiseTotals('comment', newest.slice(from, from + 100));
    return true;
  }

  /** The posts the collections list that we hold now, by ap_id; `loaded` is null for one held before, which was not read. */
  const kept = new Map<string, { entry: Entry; carrier: string; via: Vouch; pinned: boolean; loaded: Loaded | null }>();
  const totals = { posts: 0, comments: 0 };
  /** The listing was not read to its end, for a reason that may pass: its server is down, or the run's time was over. */
  let cutOff = false;

  let capped = false;
  for (const [label, url] of [
    ['featured', community.featuredUrl],
    ['outbox', community.outboxUrl],
  ] as const) {
    if (!url || options.signal?.aborted) continue;
    let items: CollectionItem[];
    try {
      items = await readCollection(
        url,
        fetch,
        { pages: limits.collectionPages, items: limits.collectionItems },
        { origins: [originOf(url)], servedFrom: originOf(url) },
      );
    } catch (error) {
      if (!(error instanceof FetchFailure)) throw error;
      // Pinned posts are a bonus; the outbox is the backfill.
      if (label === 'outbox' && isTransient(error) && !interrupted())
        return { outcome: 'retry', posts, comments, note: `outbox: ${error.message}` };
      notes.push(`${label}: ${error.message}`);
      continue;
    }
    const entries = items.map(({ item, origin }) => ({ entry: entryOf(item), origin }));
    const ids = entries.flatMap(({ entry }) => (entry ? [entry.id] : []));
    const held = new Set(ids.length === 0 ? [] : (await heldPosts(ids)).map(({ apId }) => apId));
    for (const { entry, origin } of entries) {
      if (kept.size >= limits.posts) {
        capped = true;
        break;
      }
      if (options.signal?.aborted) break;
      if (!entry || seen.has(entry.id) || budget.spent) continue;
      seen.add(entry.id);
      const found = { entry, carrier: origin, via: vouch(url), pinned: label === 'featured' };
      // With a listing a held post has nothing more to tell; without one its document may offer its comments.
      if (listing && held.has(entry.id)) {
        kept.set(entry.id, { ...found, loaded: null });
        continue;
      }
      if (refusedBefore.ids.has(entry.id)) continue;
      // An earlier run took this join's posts: what came since is sent to us like any new post.
      if (!held.has(entry.id) && claimed.posts + posts >= limits.posts) {
        capped = true;
        continue;
      }
      const loaded = await load(entry, origin);
      if (!('json' in loaded)) {
        tally(entry.id, loaded);
        continue;
      }
      const outcome = await storeObject(loaded.json, found.via, {
        fetch,
        depth: 0,
        confine: { kind: 'post' },
        envelopes: entry.envelopes,
        backfill,
      });
      tally(entry.id, outcome);
      if (outcome.status !== 'stored') continue;
      if (outcome.created) posts += 1;
      kept.set(outcome.apId, { ...found, loaded });
    }
  }

  if (capped) notes.push(`stopped at ${limits.posts} posts`);

  const held = kept.size === 0 ? [] : await heldPosts([...kept.keys()]);
  // How far back the listing is read. A pinned post may be years old, so it only counts when there is no other.
  const newest = held.filter(({ apId }) => !kept.get(apId)?.pinned);
  const since = new Date(Math.min(...(newest.length > 0 ? newest : held).map(({ publishedAt }) => publishedAt.getTime())));
  // With the posts in, whatever is left is for the comments' runs, all of which are still to come.
  const postsAreIn = listing !== null && held.length > 0 && claimed.attempt <= limits.postRuns;
  const mayRetry = postsAreIn || retryWaitMs(claimed.attempt, limits) !== undefined;
  const mayCarryOn = claimed.attempt < limits.postRuns + limits.commentRuns;

  if (!listing) notes.push(`no public listing to read (${community.software ?? 'unknown software'})`);
  let listed = false;
  let communityNumber: number | undefined;
  if (listing && held.length > 0 && !interrupted()) {
    await requeueSkippedForAll(stored);
    try {
      let read = 0;
      for await (const page of listing.posts()) {
        totals.posts += await raiseTotals('post', page);
        const last = page.at(-1);
        communityNumber ??= last?.communityNumber;
        if (!last || last.publishedAt <= since || ++read >= limits.collectionPages) break;
      }
      listed = communityNumber !== undefined;
      if (!listed) notes.push('post listing: it has no posts of the community');
    } catch (error) {
      if (!(error instanceof FetchFailure)) throw error;
      cutOff ||= isTransient(error);
      if (!budget.spent) notes.push(`post listing: ${error.message}`);
    }
    // The other communities' posts come before this one's comments. Once: the runs after it are the comments'.
    if (listed && posts > 0 && claimed.attempt <= limits.postRuns) {
      return { outcome: 'more', posts, comments, note: notes.join('; ') || null, waitMs: limited.size > 0 ? limits.retryAfterMs[0] : 0 };
    }
    if (communityNumber !== undefined && listed) {
      const open = held.filter((post) => !post.deletedAt && !post.removedAt && !post.locked);
      listed = await backfillListed(listing.url, listing.comments(communityNumber), new Map(open.map(({ apId, id }) => [apId, id])), since);
    }
  }
  if (!listed && limited.size === 0 && !(cutOff && mayRetry)) {
    for (const [apId, { entry, carrier, via, ...post }] of kept) {
      if (interrupted()) break;
      const loaded = post.loaded ?? (await load(entry, carrier));
      if ('json' in loaded) await backfillComments(loaded.json, apId, via, loaded.origin);
      else tally(entry.id, loaded);
    }
  }

  if (totals.posts + totals.comments > 0) notes.push(`vote totals of ${totals.posts} posts and ${totals.comments} comments`);
  if (budget.timedOut) notes.push('stopped at the end of its lease');
  else if (budget.spent) notes.push(`stopped at ${limits.requests} requests`);
  if (unreachable > 0) notes.push(`${unreachable} objects could not be reached`);
  const leftAlone = [
    ...[...refusedBefore.hosts].filter(([, count]) => count >= limits.hostRefusals),
    ...[...failures].filter(([, count]) => count >= limits.hostFailures),
  ].map(([host]) => host);
  if (leftAlone.length > 0) notes.push(`left alone: ${leftAlone.join(', ')}`);
  if (limited.size > 0) notes.push(`asked to slow down by ${[...limited].join(', ')}`);
  const report = { posts, comments, note: notes.join('; ') || null };
  if (options.signal?.aborted) return { ...report, outcome: 'stopped', note: 'interrupted by the worker stopping' };
  const later: BackfillReport = postsAreIn
    ? { ...report, outcome: 'more', waitMs: limits.retryAfterMs[0] }
    : { ...report, outcome: 'retry' };
  // A run that was asked to slow down comes back later, while it has tries left; what it has is good without that.
  if (limited.size > 0 && mayRetry) return later;
  // Carried on only for as long as that brings something.
  if (listing && budget.spent && posts + comments > 0 && mayCarryOn) return { ...report, outcome: 'more' };
  return (cutOff || unreachable > 0) && mayRetry ? later : { ...report, outcome: 'done' };
}

/** Backfills run at once. They share the turns of each host (polite), so a server is still asked one thing at a time. */
const atOnce = 4;

export type BackfillRunOptions = BackfillOptions & {
  /** Runs one call makes before it returns; as many as are due when left out (tests set it). */
  maxRuns?: number;
  /** How often a slot with nothing to do looks again while another is at work. */
  idleMs?: number;
};

/**
 * Claims due backfills, a few at once, runs and settles each until none is due; returns how many
 * runs that was. While one is at work the other slots keep looking, since communities are
 * joined one after the other. With the federation switch off it claims nothing, so a queued
 * backfill waits without spending an attempt. When a claim or a settle fails nothing more is
 * claimed, the runs in progress end as they would, and then it throws.
 */
export async function backfillDue(options: BackfillRunOptions = {}): Promise<number> {
  const { signal, maxRuns = Infinity, idleMs = 5_000 } = options;
  const now = options.now ?? (() => new Date());
  const principal = await systemPrincipal(db(), 'scheduled');
  let ran = 0;
  let failed = false;
  const over = () => failed || signal?.aborted === true || ran >= maxRuns;
  const next = async (): Promise<ClaimedBackfill | null> => {
    if (over() || !(await federationOn())) return null;
    const claimGrant = await authorize('remote.backfill_claim', principal, {});
    if (!claimGrant.ok) throw new Error(`remote.backfill_claim refused: ${claimGrant.reason}`);
    const claimed = await claimBackfill(claimGrant.grant, { now: now() });
    if (claimed) ran += 1;
    return claimed;
  };
  // One claim finds out whether anything is due; only then is there work for the others.
  const first = await next();
  if (!first) return 0;
  /** Slots that run a backfill or are asking for one. */
  let working = atOnce;
  const slot = async (due?: ClaimedBackfill) => {
    try {
      let claimed = due ?? (await next());
      for (;;) {
        while (claimed) {
          await runAndSettle(claimed, options, principal);
          claimed = await next();
        }
        working -= 1;
        if (over() || working === 0) return;
        await setTimeout(idleMs, undefined, { signal }).catch(() => undefined);
        // The others have ended: work due now is for the job's next run, which has every slot.
        if (over() || working === 0) return;
        working += 1;
        claimed = await next();
      }
    } catch (error) {
      failed = true;
      throw error;
    }
  };
  const ends = await Promise.allSettled([slot(first), ...Array.from({ length: atOnce - 1 }, () => slot())]);
  for (const end of ends) if (end.status === 'rejected') throw end.reason;
  return ran;
}

/** The longest note kept. */
const noteMax = 1000;

async function runAndSettle(claimed: ClaimedBackfill, options: BackfillOptions, principal: SystemPrincipal): Promise<void> {
  const limits = options.limits ?? backfillLimits;
  const now = options.now ?? (() => new Date());
  const stored: string[] = [];
  let report: BackfillReport;
  if (claimed.attempt > maxBackfillAttempts) {
    report = { outcome: 'failed', posts: 0, comments: 0, note: 'gave up: the backfill kept stopping before it finished' };
  } else {
    try {
      report = await runBackfill(claimed, options, stored);
    } catch (error) {
      console.error(`backfill of ${claimed.apId} broke`, error);
      report = { outcome: 'retry', posts: 0, comments: 0, note: error instanceof Error ? error.message : String(error) };
    }
  }
  await requeueSkippedForAll(stored);
  const { outcome, posts, comments } = report;
  // It can quote what a peer or the database said.
  const note = report.note && withoutNul(report.note).slice(0, noteMax);
  const { attempt, leaseUntil } = claimed;
  const base = { claim: { attempt, leaseUntil }, posts, comments, note };
  const again = (waitMs: number, attempts = attempt): BackfillResult => ({
    ...base,
    outcome: 'retry',
    retryAt: new Date(now().getTime() + waitMs),
    attempts,
  });
  const waitMs = retryWaitMs(attempt, limits);
  let result: BackfillResult;
  // A failure while the worker stops may be the stop's own doing.
  if (outcome === 'stopped' || (outcome === 'retry' && options.signal?.aborted)) result = again(0, attempt - 1);
  // The posts' runs are over, whichever this was.
  else if (outcome === 'more') result = again(report.waitMs ?? 0, Math.max(attempt, limits.postRuns));
  else if (outcome === 'retry' && waitMs !== undefined) result = again(waitMs);
  else result = { ...base, outcome: outcome === 'done' ? 'done' : 'failed', now: now() };
  if (result.outcome !== 'retry') refusals.delete(claimed.communityId);
  const settleGrant = await authorize('remote.backfill_settle', principal, { communityId: claimed.communityId });
  if (!settleGrant.ok) throw new Error(`remote.backfill_settle refused: ${settleGrant.reason}`);
  if (!(await settleBackfill(settleGrant.grant, result)).settled) {
    console.warn(`backfill of ${claimed.apId} (attempt ${attempt}) ended after its lease ran out; the result is dropped`);
  }
}
