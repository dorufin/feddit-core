import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { authorize } from '../authz/authorize.ts';
import { systemPrincipal } from '../authz/system.ts';
import { db } from '../db/read.ts';
import { comments, posts } from '../db/tables/content.ts';
import { instances } from '../db/tables/instances.ts';
import { writer } from '../db/write.ts';
import { truncateAll } from '../testing/db.ts';
import { seedActor, seedInstance } from '../testing/seed.ts';
import { outboxEvents, seedComment, seedPost } from '../testing/seed-az.ts';
import { seedLocalInstance } from '../testing/seed-fed-a.ts';
import { tx } from '../tx/tx.ts';
import {
  backfillLimits,
  claimBackfill,
  queueBackfill,
  requeueAfterMs,
  raiseVoteTotals,
  settleBackfill,
  type BackfillClaim,
  type SourceTotals,
} from './backfill.ts';
import { backfills } from './tables.ts';

// A minute ahead of the database clock, so rows queued with now() are already due.
const now = new Date(Date.now() + 60_000);
const later = (ms: number) => new Date(now.getTime() + ms);

type SettleBody =
  | { outcome: 'done' | 'failed'; posts: number; comments: number; note: string | null; now: Date }
  | { outcome: 'retry'; posts: number; comments: number; note: string | null; retryAt: Date; attempts?: number };

async function world() {
  await seedLocalInstance('rem.test');
  const lemmy = await seedInstance('lemmy.test', false);
  const lab = await seedActor(lemmy, 'Group', 'lab', { apId: 'https://lemmy.test/c/lab', outboxUrl: 'https://lemmy.test/c/lab/outbox' });
  const principal = await systemPrincipal(db(), 'scheduled');
  const claim = async (at: Date) => {
    const decision = await authorize('remote.backfill_claim', principal, {});
    if (!decision.ok) throw new Error(decision.reason);
    return claimBackfill(decision.grant, { now: at });
  };
  const settle = async (claim: BackfillClaim, result: SettleBody) => {
    const decision = await authorize('remote.backfill_settle', principal, { communityId: lab.id });
    if (!decision.ok) throw new Error(decision.reason);
    return settleBackfill(decision.grant, { ...result, claim });
  };
  const queue = () => tx((t) => queueBackfill(t, lab.id));
  const row = async () => (await db().select().from(backfills).where(eq(backfills.communityId, lab.id)))[0];
  /** Joins it again, `ago` after its last backfill finished. */
  const rejoin = async (ago = requeueAfterMs + 60_000) => {
    await writer()
      .update(backfills)
      .set({ finishedAt: new Date(Date.now() - ago) });
    await queue();
  };
  return { lab, claim, settle, queue, rejoin, row };
}

const types = async () => (await outboxEvents()).map((event) => (event as { type: string }).type);

beforeEach(truncateAll);

describe('the backfill queue', () => {
  test('a queued community is claimed once, with the collections to read, and not again while it runs', async () => {
    const w = await world();
    await w.queue();
    await w.queue();
    expect(await w.claim(now)).toMatchObject({
      communityId: w.lab.id,
      apId: 'https://lemmy.test/c/lab',
      outboxUrl: 'https://lemmy.test/c/lab/outbox',
      attempt: 1,
    });
    expect(await w.claim(now)).toBeNull();
    expect(await w.row()).toMatchObject({ state: 'running', attempts: 1 });
    expect(await types()).toEqual(['backfill.started']);
  });

  test('a worker that died leaves a lease that runs out, and the next worker takes the backfill over', async () => {
    const w = await world();
    await w.queue();
    await w.claim(now);
    expect(await w.claim(later(backfillLimits.leaseMs - 1000))).toBeNull();
    expect(await w.claim(later(backfillLimits.leaseMs + 1000))).toMatchObject({ attempt: 2 });
  });

  test('a run to be tried again waits for its time; a finished one is queued again by the next accepted follow', async () => {
    const w = await world();
    await w.queue();
    const first = await w.claim(now);
    const retryAt = later(5 * 60 * 1000);
    expect(await w.settle(first!, { outcome: 'retry', posts: 3, comments: 0, note: 'the outbox is down', retryAt })).toEqual({
      settled: true,
    });
    expect(await w.claim(later(60 * 1000))).toBeNull();
    const second = await w.claim(later(6 * 60 * 1000));
    expect(second).toMatchObject({ attempt: 2 });

    expect(await w.settle(second!, { outcome: 'done', posts: 4, comments: 2, note: null, now: later(7 * 60 * 1000) })).toEqual({
      settled: true,
    });
    expect(await w.row()).toMatchObject({ state: 'done', posts: 7, comments: 2 });
    expect(await types()).toEqual(['backfill.started', 'backfill.started', 'backfill.settled']);
    // Settling what is not running changes nothing.
    expect(await w.settle(second!, { outcome: 'failed', posts: 0, comments: 0, note: 'late', now: later(8 * 60 * 1000) })).toEqual({
      settled: false,
    });

    // Someone else here joins within the week: what is new since comes by itself.
    await w.rejoin(requeueAfterMs - 60_000);
    expect(await w.row()).toMatchObject({ state: 'done', posts: 7, comments: 2 });
    await w.rejoin();
    // A new join: it counts from nothing.
    expect(await w.row()).toMatchObject({ state: 'pending', attempts: 0, posts: 0, comments: 0, note: null });
    expect(await w.claim(later(9 * 60 * 1000))).toMatchObject({ attempt: 1 });
  });

  test('one that failed is queued again at once', async () => {
    const w = await world();
    await w.queue();
    const claimed = await w.claim(now);
    await w.settle(claimed!, { outcome: 'failed', posts: 0, comments: 0, note: 'down', now });
    await w.queue();
    expect(await w.row()).toMatchObject({ state: 'pending', attempts: 0 });
  });

  test('a worker whose lease ran out cannot settle what another worker took over', async () => {
    const w = await world();
    await w.queue();
    const slow = await w.claim(now);
    const takeover = await w.claim(later(backfillLimits.leaseMs + 1000));
    expect(takeover).toMatchObject({ attempt: 2 });

    // The first worker finishes late: its result is dropped, the second's run is untouched.
    expect(await w.settle(slow!, { outcome: 'done', posts: 9, comments: 9, note: 'late', now: later(20 * 60 * 1000) })).toEqual({
      settled: false,
    });
    expect(await w.row()).toMatchObject({ state: 'running', attempts: 2, posts: 0, comments: 0, note: null });
    expect(await w.settle(takeover!, { outcome: 'done', posts: 1, comments: 0, note: null, now: later(21 * 60 * 1000) })).toEqual({
      settled: true,
    });
    expect(await w.row()).toMatchObject({ state: 'done', posts: 1 });
    expect(await types()).toEqual(['backfill.started', 'backfill.started', 'backfill.settled']);
  });

  test('nor can one that outlived a whole later run of the same backfill, whatever its attempt number', async () => {
    const w = await world();
    await w.queue();
    const stale = await w.claim(now);
    const takeover = await w.claim(later(backfillLimits.leaseMs + 1000));
    await w.settle(takeover!, { outcome: 'done', posts: 1, comments: 0, note: null, now: later(17 * 60 * 1000) });
    // Followed again: a new run, with the attempt number the stale worker holds.
    await w.rejoin();
    const again = await w.claim(later(2 * 60 * 60 * 1000));
    expect(again).toMatchObject({ attempt: stale!.attempt });
    expect(await w.settle(stale!, { outcome: 'failed', posts: 0, comments: 0, note: 'stale', now: later(3 * 60 * 60 * 1000) })).toEqual({
      settled: false,
    });
    expect(await w.row()).toMatchObject({ state: 'running', attempts: 1 });
  });

  test('those that have not had their posts come before the comments of the others, however long those wait', async () => {
    const w = await world();
    const other = await seedActor(await seedInstance('shore.example', false), 'Group', 'tides');
    await w.queue();
    const first = await w.claim(now);
    await tx((t) => queueBackfill(t, other.id));
    const { postRuns } = backfillLimits;
    expect(await w.settle(first!, { outcome: 'retry', posts: 3, comments: 0, note: null, retryAt: now, attempts: postRuns })).toEqual({
      settled: true,
    });
    expect(await w.row()).toMatchObject({ state: 'pending', attempts: postRuns, posts: 3, finishedAt: null });
    await writer().execute(sql`update backfills set next_attempt_at = ${now.toISOString()}::timestamptz where community_id = ${other.id}`);
    await writer().execute(sql`update backfills set next_attempt_at = now() where community_id = ${w.lab.id}`);
    expect(await types()).toEqual(['backfill.started']);
    expect(await w.claim(now)).toMatchObject({ communityId: other.id });
    expect(await w.claim(now)).toMatchObject({ communityId: w.lab.id, attempt: postRuns + 1, queuedAt: first!.queuedAt, posts: 3 });
  });
});

describe('the source’s vote totals', () => {
  test('raise ours and never lower them, on remote posts and comments of the community alone', async () => {
    const w = await world();
    const shore = await seedInstance('shore.example', false);
    const [here] = await db().select().from(instances).where(eq(instances.local, true));
    const ida = await seedActor(shore, 'Person', 'ida');
    const tides = await seedActor(shore, 'Group', 'tides');
    const post = await seedPost(shore, w.lab, ida, { upvotes: 5, downvotes: 5 });
    const elsewhere = await seedPost(shore, tides, ida);
    const ours = await seedPost(here!, w.lab, ida);
    const comment = await seedComment(shore, post, ida);
    const foreign = await seedComment(shore, elsewhere, ida);
    const ourComment = await seedComment(here!, post, ida);

    const raise = async (kind: SourceTotals['kind'], objects: { apId: string }[], upvotes = 9, downvotes = 2) => {
      const decision = await authorize('remote.backfill_tally', await systemPrincipal(db(), 'scheduled'), { communityId: w.lab.id });
      if (!decision.ok) throw new Error(decision.reason);
      return raiseVoteTotals(decision.grant, { kind, totals: objects.map(({ apId }) => ({ apId, upvotes, downvotes })) });
    };
    expect(await raise('post', [post, elsewhere, ours, { apId: 'https://shore.example/post/404' }])).toEqual({ held: 1 });
    expect(await raise('comment', [comment, foreign, ourComment])).toEqual({ held: 1 });
    expect(await raise('comment', [comment], 3, 1)).toEqual({ held: 1 });

    const tallies = async (table: typeof posts | typeof comments) =>
      Object.fromEntries((await db().select().from(table)).map((row) => [row.apId, [row.upvotes, row.downvotes]]));
    expect(await tallies(posts)).toEqual({ [post.apId]: [9, 5], [elsewhere.apId]: [0, 0], [ours.apId]: [0, 0] });
    expect(await tallies(comments)).toEqual({ [comment.apId]: [9, 2], [foreign.apId]: [0, 0], [ourComment.apId]: [0, 0] });
    // Told once for each write that changed something.
    expect((await types()).filter((type) => type === 'backfill.tallied')).toHaveLength(2);
    for (const wrong of [-1, 1.5, 10_000_001]) await expect(raise('post', [post], wrong)).rejects.toThrow();
  });
});
