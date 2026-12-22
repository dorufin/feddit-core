import type { ActingPrincipal } from '@feddit-core/schema/authz';
import type { Uuid } from '@feddit-core/schema/ids';
import type { ActorRef } from '@feddit-core/schema/views';
import { and, asc, desc, eq, isNotNull, isNull, lt, sql, type SQL } from 'drizzle-orm';
import { adminReader } from '../authz/admin-read.ts';
import { authorize } from '../authz/authorize.ts';
import { db, type Queryable } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { follows } from '../db/tables/follows.ts';
import { instances } from '../db/tables/instances.ts';
import { actorRef } from '../directory/ref.ts';
import { refusedAsResult, type Result } from '../identity/result.ts';
import { communityRemovals } from '../moderation/tables.ts';
import { writeModlog } from '../modlog/write.ts';
import { defineMutation } from '../tx/mutation.ts';
import { endLine, heldBy, type LineClaim } from './line.ts';
import { maxLines, parseList, type ListLine } from './list.ts';
import { siteAccount, homeAddLines, homeAdds, type AddOutcome } from './tables.ts';

// Adding communities to Home from a list of addresses: the request here, the queue the worker empties
// (federation/src/home/run.ts looks each address up), and the read of how it goes.

/** How long a finished list can be read. */
export const keepAddsMs = 7 * 24 * 60 * 60 * 1000;
/** How long a finished list is shown to the admin who asked for it, without their asking for it by its id. */
const showAddsMs = 24 * 60 * 60 * 1000;
/** A worker has a claimed line this long: far more than one lookup may take (federation resolve/limit.ts). */
export const lineLeaseMs = 2 * 60 * 1000;
/** A server that does not answer is asked again after each of these waits, then the line fails. */
export const lineRetryMs = [60_000, 10 * 60_000] as const;
/** The most times a line is worked on. One claimed more often keeps ending its worker, and is given up. */
export const maxLineAttempts = lineRetryMs.length + 1;

/** Queues a list. A line with no address ends at once, so its author is told. Lists finished over a week ago go. */
export const requestAdd = defineMutation({
  action: 'home.add',
  emits: ['home.add_requested', 'home.add_finished'],
  recheck: true,
  async run(t, grant, { lines }: { lines: readonly ListLine[] }) {
    await t.db.delete(homeAdds).where(lt(homeAdds.finishedAt, new Date(Date.now() - keepAddsMs)));
    const open = lines.some(({ host }) => host !== '');
    const [add] = await t.db
      .insert(homeAdds)
      .values({ requestedBy: grant.actorId, finishedAt: open ? null : new Date() })
      .returning({ id: homeAdds.id });
    const addId = add!.id;
    await t.db.insert(homeAddLines).values(
      lines.map(({ address, host }, position) => ({
        addId,
        position,
        address,
        host,
        ...(host === '' && { state: 'done' as const, outcome: 'failed' as const, reason: 'home.address_invalid' }),
      })),
    );
    const modlogId = await writeModlog(t.db, grant, {
      community: null,
      target: null,
      reason: null,
      details: { public: false, addresses: lines.length },
    });
    await t.emit({ type: 'home.add_requested', v: 1, addId, lines: lines.length, actorId: grant.actorId, modlogId });
    if (!open) await t.emit({ type: 'home.add_finished', v: 1, addId });
    return { addId };
  },
});

/** home.add for web: queues the addresses of a pasted text (list.ts), up to 500 different ones. */
export async function requestAddAs(principal: ActingPrincipal, text: string): Promise<Result<{ addId: Uuid }>> {
  const decision = await authorize('home.add', principal, {});
  if (!decision.ok) return decision;
  const lines = parseList(text);
  if (lines.length === 0) return { ok: false, reason: 'home.list_empty' };
  if (lines.length > maxLines) return { ok: false, reason: 'home.list_too_long' };
  return refusedAsResult(() => requestAdd(decision.grant, { lines }));
}

export type ClaimedLine = LineClaim & { address: string; requestedBy: Uuid | null };

/**
 * Takes the next due line (waiting, or left running by a worker that stopped) and leases it; null when none
 * is. A host with a line in hand is passed over, so its server is asked for one community at a time, whichever
 * list or worker asks.
 */
export const claimLine = defineMutation({
  action: 'home.add_claim',
  emits: ['home.add_finished'],
  async run(t, _grant, { now }: { now: Date }): Promise<ClaimedLine | null> {
    const at = now.toISOString();
    // Claims take turns, so two workers cannot both find a host free.
    await t.db.execute(sql`select pg_advisory_xact_lock(hashtext('feddit-core.home_add_claim'))`);
    // Materialized, so the next line is looked for once: as a plain subquery the planner may run it for each line it
    // could update, and with the ones it has just taken skipped it would take the whole list and name one.
    const [line] = await t.db.execute<ClaimedLine>(sql`
      with next as materialized (
        select due.add_id, due.position, adds.requested_by
        from ${homeAddLines} as due join ${homeAdds} as adds on adds.id = due.add_id
        where ((due.state = 'queued' and due.next_attempt_at <= ${at}::timestamptz) or (due.state = 'running' and due.lease_until < ${at}::timestamptz))
          and not exists (
            select 1 from ${homeAddLines} as busy
            where busy.host = due.host and busy.state = 'running' and busy.lease_until >= ${at}::timestamptz
          )
        order by due.add_id, due.position
        limit 1
        for update of due skip locked
      )
      update ${homeAddLines} as line
      set state = 'running', attempts = attempts + 1, lease_until = ${new Date(now.getTime() + lineLeaseMs).toISOString()}::timestamptz
      from next
      where line.add_id = next.add_id and line.position = next.position
      returning line.add_id as "addId", line.position, line.attempts, line.address, next.requested_by as "requestedBy"`);
    return line ?? null;
  },
});

export type LineEnd =
  | { outcome: Exclude<AddOutcome, 'added'>; reason?: string; communityId?: Uuid }
  /** Back in line, for its server's next chance; `back` gives the attempt back (the worker stopped, or federation is off). */
  | { retryAt: Date; reason?: string; back?: true };

/** Ends a claimed line that was not put on Home (putOnHome ends the others), or puts it back in line. */
export const settleLine = defineMutation({
  action: 'home.add_settle',
  emits: ['home.add_finished'],
  async run(t, grant, { attempts, end }: { attempts: number; end: LineEnd }) {
    const claim = { ...grant.subject, attempts };
    if ('outcome' in end) return { settled: await endLine(t, claim, end) };
    const [row] = await t.db
      .update(homeAddLines)
      .set({
        state: 'queued',
        leaseUntil: null,
        nextAttemptAt: end.retryAt,
        reason: end.reason ?? null,
        ...(end.back && { attempts: sql`${homeAddLines.attempts} - 1` }),
      })
      .where(heldBy(claim))
      .returning({ position: homeAddLines.position });
    return { settled: row !== undefined };
  },
});

export const lineStates = ['queued', 'looking', 'joined', 'waiting', 'already', 'not_found', 'not_community', 'removed', 'failed'] as const;
/**
 * A line as the list's reader sees it. `queued` waits its turn (with a `reason`, for another try); `waiting` is on
 * Home and its server has not yet accepted the join; `failed` says why in `reason`.
 */
export type AddLine = { address: string; state: (typeof lineStates)[number]; reason: string | null; community: ActorRef | null };
export type AddList = { id: Uuid; createdAt: string; finishedAt: string | null; lines: AddLine[] };

/**
 * The list to show an admin who names none, by its id: the newest still worked on, whoever asked for it, else their
 * own newest if it ended within a day. For an admin only (adminReader).
 */
export async function shownAdd(viewer: ActingPrincipal | null, q: Queryable = db()): Promise<Result<{ addId: Uuid | null }>> {
  const allowed = await adminReader(viewer, q);
  if (!allowed.ok) return allowed;
  const newest = async (where: SQL) => {
    const [add] = await q
      .select({ id: homeAdds.id, finishedAt: homeAdds.finishedAt })
      .from(homeAdds)
      .where(where)
      .orderBy(desc(homeAdds.createdAt), desc(homeAdds.id))
      .limit(1);
    return add;
  };
  const running = await newest(isNull(homeAdds.finishedAt));
  if (running || !viewer) return { ok: true, addId: running?.id ?? null };
  const own = await newest(eq(homeAdds.requestedBy, viewer.actorId));
  const recent = own?.finishedAt && own.finishedAt.getTime() > Date.now() - showAddsMs;
  return { ok: true, addId: recent ? own.id : null };
}

/** A list and how each line stands now, null when there is none by this id or it ended over a week ago; for an admin only (adminReader). */
export async function readAdd(viewer: ActingPrincipal | null, addId: Uuid, q: Queryable = db()): Promise<Result<{ add: AddList | null }>> {
  const allowed = await adminReader(viewer, q);
  if (!allowed.ok) return allowed;
  const [add] = await q.select().from(homeAdds).where(eq(homeAdds.id, addId));
  if (!add || (add.finishedAt && add.finishedAt.getTime() < Date.now() - keepAddsMs)) return { ok: true, add: null };
  const rows = await q
    .select({
      address: homeAddLines.address,
      state: homeAddLines.state,
      outcome: homeAddLines.outcome,
      reason: homeAddLines.reason,
      follow: follows.state,
      removed: sql<boolean>`${communityRemovals.communityId} is not null`,
      community: {
        id: actors.id,
        apId: actors.apId,
        kind: actors.kind,
        name: actors.name,
        displayName: actors.displayName,
        local: actors.local,
      },
      host: instances.domain,
    })
    .from(homeAddLines)
    .leftJoin(actors, eq(actors.id, homeAddLines.communityId))
    .leftJoin(instances, eq(instances.id, actors.instanceId))
    .leftJoin(communityRemovals, eq(communityRemovals.communityId, actors.id))
    .leftJoin(siteAccount, isNotNull(siteAccount.actorId))
    .leftJoin(follows, and(eq(follows.followeeId, actors.id), eq(follows.followerId, siteAccount.actorId)))
    .where(eq(homeAddLines.addId, addId))
    .orderBy(asc(homeAddLines.position));
  return {
    ok: true,
    add: {
      id: add.id,
      createdAt: add.createdAt.toISOString(),
      finishedAt: add.finishedAt?.toISOString() ?? null,
      lines: rows.map((row) => ({
        address: row.address,
        ...standing(row),
        community: row.community && row.host ? actorRef({ ...row.community, host: row.host }) : null,
      })),
    },
  };
}

/** What a stored line comes to now: one that was added is as its follow stands, which its server may have answered since. */
function standing(row: {
  state: (typeof homeAddLines.$inferSelect)['state'];
  outcome: AddOutcome | null;
  reason: string | null;
  follow: 'pending' | 'accepted' | null;
  removed: boolean;
}): Pick<AddLine, 'state' | 'reason'> {
  if (row.outcome === null) return { state: row.state === 'running' ? 'looking' : 'queued', reason: row.reason };
  if (row.outcome !== 'added') return { state: row.outcome, reason: row.reason };
  if (row.follow === 'accepted') return { state: 'joined', reason: null };
  if (row.follow === 'pending') return { state: 'waiting', reason: null };
  if (row.removed) return { state: 'removed', reason: null };
  // Its server's Reject ended the follow.
  return { state: 'failed', reason: 'home.join_refused' };
}
