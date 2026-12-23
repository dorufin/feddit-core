import type { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { and, eq, sql } from 'drizzle-orm';
import { actors } from '../db/tables/actors.ts';
import { comments, posts } from '../db/tables/content.ts';
import { defineMutation } from '../tx/mutation.ts';
import type { OpenTx } from '../tx/tx.ts';
import { backfills } from './tables.ts';

// Owned by lane REM. The queue of FEP-7888 style backfills of followed remote communities. The
// consumer in federation/src/backfill queues a community when our follow of it is accepted; the
// job there claims it, fetches, and settles it. This is the queue's side, three small writes, and
// the one write of a backfill that is not a post or a comment: the source's vote totals.

/** The backfill's figures, as data. */
export type BackfillLimits = {
  posts: number;
  commentsPerPost: number;
  comments: number;
  collectionPages: number;
  collectionItems: number;
  listingPages: number;
  hostFailures: number;
  hostRefusals: number;
  requests: number;
  leaseMs: number;
  /** A run makes no request in the last part of its lease, so it settles while it still owns the row. */
  settleMarginMs: number;
  postRuns: number;
  commentRuns: number;
  retryAfterMs: readonly number[];
};

export const backfillLimits: BackfillLimits = {
  /** Posts stored each time a community is joined, whatever its runs, the featured collection first. */
  posts: 50,
  /**
   * Comments of one post, and of the whole community each time it is joined, whatever its runs.
   * A run takes them from the newest `comments` the community's own listing has, and of a post
   * the first `commentsPerPost` among those, held ones included.
   */
  commentsPerPost: 300,
  comments: 2000,
  /** Pages followed in one collection. */
  collectionPages: 3,
  /** Items read from one collection. */
  collectionItems: 100,
  /** Pages of the community's comment listing read in one run (50 comments a page). */
  listingPages: 60,
  /** Failed requests to one host after which a run asks it nothing more; a 429 stops it at once. */
  hostFailures: 3,
  /**
   * Refusals (no such object, one that is gone, a wrong document, an object of something else) after which a host
   * other than the community's own is left alone for the rest of the backfill. An object it does
   * serve takes one off the count, so a large server is not given up for a few that are gone.
   */
  hostRefusals: 10,
  /** Requests to peers one run may make. The run stops there, keeping what it stored. */
  requests: 1500,
  /** A worker owns a claimed backfill this long; a worker that dies leaves a lease that runs out. */
  leaseMs: 15 * 60 * 1000,
  settleMarginMs: 60 * 1000,
  /**
   * The runs a join gets, counted in `attempts`: this many tries at the posts, then, once those
   * are in, this many for the comments, carried on or tried again. Nothing gives it more, so
   * `requests` times both is the most a join can ever ask of anyone.
   */
  postRuns: 3,
  commentRuns: 4,
  /** A run that failed for a reason that may pass (a peer is down) is tried again after these waits, the last one repeating, while it has runs left. */
  retryAfterMs: [5 * 60 * 1000, 60 * 60 * 1000],
};

export const maxBackfillAttempts = backfillLimits.postRuns + backfillLimits.commentRuns;

/** How long the run after `attempt` waits when that one is to be tried again; undefined when it was the last of its kind. */
export function retryWaitMs(attempt: number, { postRuns, commentRuns, retryAfterMs }: BackfillLimits): number | undefined {
  const [nth, runs] = attempt <= postRuns ? [attempt, postRuns] : [attempt - postRuns, commentRuns];
  return nth < runs ? retryAfterMs[Math.min(nth, retryAfterMs.length) - 1] : undefined;
}

/** How long a finished backfill stands before joining the community again queues another. */
export const requeueAfterMs = 7 * 24 * 60 * 60 * 1000;

/**
 * Queues the backfill of a community, in the caller's open transaction (an outbox consumer's).
 * A community that is pending or running is left alone. One that failed is queued again, and
 * so is one that finished more than `requeueAfterMs` ago, to refill what was missed. Before that
 * it is not: every person here who joins a community comes through this, a backfill costs its
 * server many requests, and new posts and comments arrive by themselves while anyone here
 * follows it. The gap left when everyone leaves and someone comes back within that time is accepted.
 */
export async function queueBackfill(t: Pick<OpenTx, 'db'>, communityId: Uuid): Promise<void> {
  await t.db
    .insert(backfills)
    .values({ communityId })
    .onConflictDoUpdate({
      target: backfills.communityId,
      set: {
        state: 'pending',
        attempts: 0,
        nextAttemptAt: sql`now()`,
        leaseUntil: null,
        queuedAt: sql`now()`,
        finishedAt: null,
        posts: 0,
        comments: 0,
        note: null,
      },
      setWhere: sql`${backfills.state} = 'failed'
        or (${backfills.state} = 'done' and ${backfills.finishedAt} < now() - ${requeueAfterMs} * interval '1 millisecond')`,
    });
}

/**
 * Which claim of a backfill a worker holds. A claim is the pair of its attempt number and the
 * lease it was given; a worker whose lease ran out and whose backfill another worker took over
 * no longer matches the row, and its result is dropped.
 */
export type BackfillClaim = { attempt: number; leaseUntil: Date };

export type ClaimedBackfill = BackfillClaim & {
  communityId: Uuid;
  apId: string;
  outboxUrl: string | null;
  featuredUrl: string | null;
  queuedAt: Date;
  /** What its runs so far stored. */
  posts: number;
  comments: number;
};

/**
 * Takes the next due backfill (pending, or running under a lease that ran out) and leases it;
 * null when none is due. Those that have not had their posts yet come before any comments.
 */
export const claimBackfill = defineMutation({
  action: 'remote.backfill_claim',
  emits: ['backfill.started'],
  async run(t, _grant, input: { now: Date }): Promise<ClaimedBackfill | null> {
    const now = input.now.toISOString();
    const leaseUntil = new Date(input.now.getTime() + backfillLimits.leaseMs).toISOString();
    const claimed = await t.db.execute<{ communityId: Uuid; attempts: number; queuedAt: string; posts: number; comments: number }>(sql`
      update ${backfills} set state = 'running', attempts = attempts + 1, lease_until = ${leaseUntil}::timestamptz
      where community_id = (
        select community_id from ${backfills}
        where (state = 'pending' and next_attempt_at <= ${now}::timestamptz)
           or (state = 'running' and lease_until < ${now}::timestamptz)
        order by attempts >= ${backfillLimits.postRuns}, next_attempt_at, community_id
        limit 1
        for update skip locked)
      returning community_id as "communityId", attempts, queued_at as "queuedAt", posts, comments`);
    const [row] = claimed;
    if (!row) return null;
    const [community] = await t.db
      .select({ apId: actors.apId, outboxUrl: actors.outboxUrl, featuredUrl: actors.featuredUrl })
      .from(actors)
      .where(eq(actors.id, row.communityId));
    if (!community) return null;
    await t.emit({ type: 'backfill.started', v: 1, communityId: row.communityId, attempt: row.attempts });
    return {
      communityId: row.communityId,
      attempt: row.attempts,
      leaseUntil: new Date(leaseUntil),
      queuedAt: new Date(row.queuedAt),
      posts: row.posts,
      comments: row.comments,
      ...community,
    };
  },
});

export type BackfillResult = { claim: BackfillClaim } & (
  | { outcome: 'done' | 'failed'; posts: number; comments: number; note: string | null; now: Date }
  /** `attempts` is what the row counts from then on, the claim's own when left out. */
  | { outcome: 'retry'; posts: number; comments: number; note: string | null; retryAt: Date; attempts?: number }
);

/**
 * Records how a claimed backfill's run ended: done, failed for good, or to be run again at
 * `retryAt`. Settles only the claim the result names (`settled: false` otherwise: the lease
 * ran out and another worker has the backfill, or it was settled already).
 */
export const settleBackfill = defineMutation({
  action: 'remote.backfill_settle',
  emits: ['backfill.settled'],
  async run(t, grant, input: BackfillResult) {
    const { communityId } = grant.subject;
    const counts = {
      posts: sql`${backfills.posts} + ${input.posts}`,
      comments: sql`${backfills.comments} + ${input.comments}`,
      note: input.note,
    };
    const [row] = await t.db
      .update(backfills)
      .set(
        input.outcome === 'retry'
          ? {
              ...counts,
              state: 'pending',
              attempts: input.attempts ?? input.claim.attempt,
              nextAttemptAt: input.retryAt,
              leaseUntil: null,
            }
          : { ...counts, state: input.outcome, leaseUntil: null, finishedAt: input.now },
      )
      .where(
        and(
          eq(backfills.communityId, communityId),
          eq(backfills.state, 'running'),
          eq(backfills.attempts, input.claim.attempt),
          eq(backfills.leaseUntil, input.claim.leaseUntil),
        ),
      )
      .returning({ posts: backfills.posts, comments: backfills.comments });
    if (!row) return { settled: false };
    if (input.outcome !== 'retry') {
      await t.emit({ type: 'backfill.settled', v: 1, communityId, state: input.outcome, posts: row.posts, comments: row.comments });
    }
    return { settled: true };
  },
});

/** A vote total a peer may claim: a whole number, up to more than any post has. */
export const VoteTotal = type('0 <= number.integer <= 10000000');

const SourceTotals = type({
  kind: "'post' | 'comment'",
  totals: type({ apId: 'string', upvotes: VoteTotal, downvotes: VoteTotal }).array(),
});
export type SourceTotals = typeof SourceTotals.infer;

/**
 * Raises the vote totals of the grant's community's posts or comments to what its own server
 * counts: we joined late, so the votes before that never reached us. `totals` is one page of its
 * listing; an ap_id we do not hold, of another community, or of an object of ours changes
 * nothing, and a total is never lowered. Answers how many of them we hold.
 *
 * No `votes` row is written, since who voted is not public. Votes that arrive later add to the
 * total as ever, so it drifts by one when someone who voted before we joined changes their
 * vote, or when a vote the source had counted is applied here after this. That is accepted.
 */
export const raiseVoteTotals = defineMutation({
  action: 'remote.backfill_tally',
  emits: ['backfill.tallied'],
  async run(t, grant, raw: SourceTotals): Promise<{ held: number }> {
    const { kind, totals } = SourceTotals.assert(raw);
    const { communityId } = grant.subject;
    // Every writer of several posts or comments takes the community row first (comments/insert.ts), so none deadlocks with this.
    await t.db.select({ id: actors.id }).from(actors).where(eq(actors.id, communityId)).for('no key update');
    const table = kind === 'post' ? posts : comments;
    const inCommunity =
      kind === 'post'
        ? sql`o.community_id = ${communityId}::uuid`
        : sql`exists (select 1 from ${posts} p where p.id = o.post_id and p.community_id = ${communityId}::uuid)`;
    const [row] = await t.db.execute<{ held: number; raised: number }>(sql`
      with held as (
        select distinct on (o.id) o.id, s.upvotes, s.downvotes
        from jsonb_to_recordset(${JSON.stringify(totals)}::jsonb) as s("apId" text, upvotes int, downvotes int)
        join ${table} o on o.ap_id = s."apId"
        where not o.local and ${inCommunity}
        order by o.id
      ), raised as (
        update ${table} o set upvotes = greatest(o.upvotes, held.upvotes), downvotes = greatest(o.downvotes, held.downvotes)
        from held
        where o.id = held.id and (held.upvotes > o.upvotes or held.downvotes > o.downvotes)
        returning o.id
      )
      select (select count(*) from held)::int as held, (select count(*) from raised)::int as raised`);
    const { held = 0, raised = 0 } = row ?? {};
    if (raised > 0) {
      const count = kind === 'post' ? { posts: raised, comments: 0 } : { posts: 0, comments: raised };
      await t.emit({ type: 'backfill.tallied', v: 1, communityId, ...count });
    }
    return { held };
  },
});
