import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '@feddit-core/core/db/read';
import { actors } from '@feddit-core/core/db/tables/actors';
import { comments, posts, votes } from '@feddit-core/core/db/tables/content';
import { instances } from '@feddit-core/core/db/tables/instances';
import { writer } from '@feddit-core/core/db/write';
import { deliveries } from '@feddit-core/core/delivery/tables';
import { consumer as noticeConsumer } from '@feddit-core/core/notifications/consumer';
import { notifications } from '@feddit-core/core/notifications/tables';
import { peerControls } from '@feddit-core/core/peers/tables';
import { backfillLimits, queueBackfill, requeueAfterMs } from '@feddit-core/core/remote/backfill';
import { backfills } from '@feddit-core/core/remote/tables';
import { tx } from '@feddit-core/core/tx/tx';
import type { OutboxEvent } from '@feddit-core/schema/events';
import { truncateAll } from '@feddit-core/core/testing/db';
import { outboxEvents, seedComment, seedPost } from '@feddit-core/core/testing/seed-az';
import { actorDocument, nodeInfoRoutes, rsaKeys, stubFetch } from '@feddit-core/core/testing/seed-fed-a';
import { deliverRow, inboxState, seedInboundWorld } from '@feddit-core/core/testing/seed-fed-b';
import { consumer as deliveryConsumer } from '../delivery/consumer.ts';
import { processPending } from '../inbound/job.ts';
import { processRow } from '../inbound/pipeline.ts';
import { resetKeyFetchBudget } from '../inbound/throttle.ts';
import { activityId } from '../inbound/test-support.ts';
import { PUBLIC } from '../mapping/vocabulary.ts';
import { announceOf, collection, createOf, lab, lemmy, lemmyNote, lemmyPage, lemmyuser } from '../remote-fetch/test-support.ts';
import { forgetMissingAttempts } from '../remote-fetch/missing.ts';
import { consumer } from './consumer.ts';
import { backfillDue } from './run.ts';

type Json = Record<string, unknown>;
const { publicKeyPem } = rsaKeys();
const elsewhere = 'https://elsewhere.test';
const carol = `${elsewhere}/u/carol`;

let world: Awaited<ReturnType<typeof seedInboundWorld>>;
beforeEach(async () => {
  await truncateAll();
  resetKeyFetchBudget();
  forgetMissingAttempts();
  world = await seedInboundWorld();
});

/** What lemmy.test and elsewhere.test serve: the community, its collections, and carol, a user of another server. */
function peers(routes: Record<string, { status?: number; body?: unknown }> = {}) {
  const group = actorDocument('lemmy.test', 'lab', {
    kind: 'Group',
    publicKeyPem,
    extra: { featured: `${lab}/featured`, attributedTo: `${lab}/moderators`, name: 'Lemmy lab' },
  });
  return stubFetch({
    [lab]: { body: group },
    [carol]: { body: actorDocument('elsewhere.test', 'carol', { publicKeyPem }) },
    ...nodeInfoRoutes('lemmy.test', 'lemmy'),
    ...nodeInfoRoutes('elsewhere.test', 'lemmy'),
    ...routes,
  });
}
const route = (url: string, body: unknown) => ({ [url]: { body } });

type FollowAccepted = Extract<OutboxEvent, { type: 'follow.accepted' }>;
const followAccepted = (extra: Partial<FollowAccepted> = {}): FollowAccepted => ({
  type: 'follow.accepted',
  v: 1,
  followId: world.alice.id,
  apId: 'https://fed-b.test/ap/activity/follow-lab',
  followerId: world.alice.id,
  followeeId: world.peers.lab.id,
  followerLocal: true,
  followeeLocal: false,
  ...extra,
});
const queue = (event = followAccepted()) => tx((t) => consumer.handle(event, t));
/** Joins it again, long enough after its last backfill finished for another. */
const rejoin = async () => {
  await writer()
    .update(backfills)
    .set({ finishedAt: new Date(Date.now() - requeueAfterMs - 60_000) })
    .where(eq(backfills.state, 'done'));
  await queue();
};
const backfill = async () => (await db().select().from(backfills).where(eq(backfills.communityId, world.peers.lab.id)))[0];
const postIds = async () => (await db().select({ apId: posts.apId }).from(posts)).map((row) => row.apId).sort();
const run = (fetch: ReturnType<typeof peers>['fetch'], extra: Parameters<typeof backfillDue>[0] = {}) =>
  backfillDue({ fetch, gapMs: 0, idleMs: 5, ...extra });

/** The lab's outbox as Lemmy serves it, its Announce of the Create of each post, and its featured. */
const listed = (page: Json) => announceOf(lab, `${lemmy}/activities/announce/${String(page.id).split('/').pop()}`, createOf(page));
const outbox = (...pages: Json[]) => route(`${lab}/outbox`, collection(`${lab}/outbox`, pages.map(listed)));
const featured = (...pages: Json[]) => route(`${lab}/featured`, collection(`${lab}/featured`, pages));

describe('when a follow is accepted', () => {
  test('a local follower of a remote community queues its backfill, and nothing else does', async () => {
    await queue(followAccepted({ followeeLocal: true, followeeId: world.community.id }));
    await queue(followAccepted({ followerLocal: false }));
    await queue(followAccepted({ followeeId: world.peers.lemmyuser.id })); // a Person
    expect(await db().select().from(backfills)).toEqual([]);

    await queue();
    await queue();
    expect(await backfill()).toMatchObject({ state: 'pending', attempts: 0 });
    expect(await db().select().from(backfills)).toHaveLength(1);
  });
});

describe('the backfill of a followed community', () => {
  test('stores the posts it offers and applies the earlier Dislike that found no target, once', async () => {
    const target = `${lemmy}/post/501`;
    // The Dislike lemmy.world announced before we held the post (spike RESULT, slice 3 open item c).
    const dislike = { id: activityId(lemmy, 'dislike'), type: 'Dislike', actor: lemmyuser, object: target, audience: lab };
    const early = await deliverRow(announceOf(lab, activityId(lemmy, 'announce'), dislike), (row) =>
      processRow(row, { fetch: peers().fetch }),
    );
    expect(early.stored).toEqual({ state: 'skipped', error: `target.missing ${target}` });

    // The community's outbox lists two posts, one by a user of another server; its featured one more.
    const foreign = lemmyPage(9, { id: `${elsewhere}/post/9`, attributedTo: carol, name: 'Real' });
    const forgery = { ...foreign, name: 'Forged by the community' };
    const server = peers({
      ...outbox(lemmyPage(500), lemmyPage(501), forgery),
      ...featured(lemmyPage(503)),
      ...route(`${elsewhere}/post/9`, foreign),
    });

    await queue();
    expect(await run(server.fetch)).toBe(1);

    expect(await postIds()).toEqual(
      [`${elsewhere}/post/9`, `${lemmy}/post/500`, `${lemmy}/post/501`, `${lemmy}/post/503`, world.t1.apId, world.t2.apId].sort(),
    );
    // This Lemmy answers its listing with a 404: the backfill ends as it would without one, and says so.
    expect(await backfill()).toMatchObject({
      state: 'done',
      posts: 4,
      comments: 0,
      note: expect.stringMatching(/^post listing: .* answered 404$/),
    });
    // The community served the other server's post in its own outbox, but is not who speaks for carol: it was read from her server.
    expect(
      (
        await db()
          .select()
          .from(posts)
          .where(eq(posts.apId, `${elsewhere}/post/9`))
      )[0]?.title,
    ).toBe('Real');
    expect(server.requests.some((request) => request.url === `${elsewhere}/post/9`)).toBe(true);
    // Lemmy's pages offer no context or replies collection, so none was looked for.
    expect(server.requests.filter((request) => /context|replies/.test(request.url))).toEqual([]);

    // The Dislike that waited is back in line and the inbound job applies it.
    expect((await inboxState(early.row.id))?.state).toBe('pending');
    await processPending();
    expect(await inboxState(early.row.id)).toEqual({ state: 'applied', error: null });
    expect(await db().select().from(votes).where(eq(votes.value, -1))).toHaveLength(1);

    // Following again fills nothing twice and applies nothing twice.
    await rejoin();
    expect(await run(server.fetch)).toBe(1);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 0 });
    expect(await processPending()).toBe(0);
    expect(await db().select().from(votes)).toHaveLength(1);
    expect(await db().select().from(posts)).toHaveLength(6);
  });

  test('reads the comments a post offers in its context collection (FEP-7888), from either server', async () => {
    const mine = lemmyNote(1, `${lemmy}/post/510`);
    const hers = lemmyNote(2, `${lemmy}/post/510`, { id: `${elsewhere}/comment/2`, attributedTo: carol });
    const contextUrl = `${lemmy}/post/510/context`;
    const server = peers({
      ...outbox(lemmyPage(510, { context: contextUrl })),
      ...route(contextUrl, collection(contextUrl, [mine, hers])),
      // Her comment is embedded above, but her server is the one that speaks for her.
      ...route(`${elsewhere}/comment/2`, {
        ...hers,
        content: '<p>As carol wrote it</p>',
        source: { content: 'As carol wrote it', mediaType: 'text/markdown' },
      }),
    });
    await queue();
    await run(server.fetch);

    expect(await backfill()).toMatchObject({ state: 'done', posts: 1, comments: 2 });
    const stored = await db().select({ apId: comments.apId, bodyMd: comments.bodyMd }).from(comments);
    expect(stored.sort((a, b) => a.apId.localeCompare(b.apId))).toEqual([
      { apId: `${elsewhere}/comment/2`, bodyMd: 'As carol wrote it' },
      { apId: `${lemmy}/comment/1`, bodyMd: 'Comment 1' },
    ]);
  });

  test('refuses a document that is not the one its listing names, and a Note where it wants posts', async () => {
    // The community lists a URL on elsewhere.test; that server answers with another host's post.
    const asked = `${elsewhere}/post/12`;
    const impostor = lemmyPage(1, { id: 'https://good.test/post/1', attributedTo: 'https://good.test/u/alice' });
    const server = peers({
      [`${lab}/outbox`]: {
        body: collection(`${lab}/outbox`, [asked, createOf(lemmyNote(30, `${lemmy}/post/540`)), createOf(lemmyPage(541))]),
      },
      ...route(asked, impostor),
    });
    await queue();
    await run(server.fetch);
    expect(await postIds()).not.toContain('https://good.test/post/1');
    expect(await db().select().from(comments)).toEqual([]);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1 });
    expect(server.requests.some((request) => request.url.startsWith('https://good.test'))).toBe(false);
  });

  test('stops at its caps and says so: posts, and requests', async () => {
    const pages = [520, 521, 522, 523].map((n) => lemmyPage(n));
    const server = peers({ ...outbox(...pages) });
    await queue();
    await run(server.fetch, { limits: { ...backfillLimits, posts: 2 } });
    expect(await backfill()).toMatchObject({ state: 'done', posts: 2, note: expect.stringContaining('stopped at 2 posts') });

    // A budget of a few requests: the community's own document and its collections use it up, then it stops.
    await rejoin();
    await run(peers({ ...outbox(lemmyPage(530, { id: `${elsewhere}/post/530`, attributedTo: carol })) }).fetch, {
      limits: { ...backfillLimits, requests: 3 },
    });
    expect((await backfill())?.note).toContain('stopped at 3 requests');
  });

  describe('a post’s own comment collection is the post author’s, so it yields comments on that post and nothing else', () => {
    const contextUrl = `${lemmy}/post/510/context`;
    const items = () => [
      lemmyNote(2, `${lemmy}/comment/1`), // a reply to a comment that is listed after it
      lemmyNote(1, `${lemmy}/post/510`),
      lemmyPage(520), // a Page is never a comment
      lemmyNote(3, `${lemmy}/post/511`), // a reply to another post
      lemmyNote(4, `${lemmy}/comment/77`), // a reply to nothing that reaches the post
      lemmyNote(5, `${lemmy}/comment/3`), // a reply to a comment that was refused
    ];
    const serve = (extra: Record<string, { status?: number; body?: unknown }> = {}) =>
      peers({
        ...outbox(lemmyPage(510, { context: contextUrl }), lemmyPage(511)),
        ...route(contextUrl, collection(contextUrl, items())),
        ...extra,
      });
    const commentIds = async () => (await db().select({ apId: comments.apId }).from(comments)).map((row) => row.apId).sort();

    test('in thread order, whatever order it lists them in; Pages and replies elsewhere are left', async () => {
      await queue();
      await run(serve().fetch);
      expect(await commentIds()).toEqual([`${lemmy}/comment/1`, `${lemmy}/comment/2`]);
      expect(await postIds()).not.toContain(`${lemmy}/post/520`);
      expect(await backfill()).toMatchObject({ state: 'done', posts: 2, comments: 2 });
      // Joined again: nothing new is stored, and the counts are this join's.
      await rejoin();
      await run(serve().fetch);
      expect(await backfill()).toMatchObject({ posts: 0, comments: 0 });
    });

    test('counts every comment it stores against the caps', async () => {
      const chain = [lemmyNote(1, `${lemmy}/post/510`), lemmyNote(2, `${lemmy}/comment/1`), lemmyNote(3, `${lemmy}/comment/2`)];
      const server = peers({ ...outbox(lemmyPage(510, { context: contextUrl })), ...route(contextUrl, collection(contextUrl, chain)) });
      await queue();
      await run(server.fetch, { limits: { ...backfillLimits, commentsPerPost: 2 } });
      expect(await commentIds()).toEqual([`${lemmy}/comment/1`, `${lemmy}/comment/2`]);
      expect(await backfill()).toMatchObject({ posts: 1, comments: 2 });

      await rejoin();
      await run(server.fetch, { limits: { ...backfillLimits, comments: 2 } });
      expect(await commentIds()).toEqual([`${lemmy}/comment/1`, `${lemmy}/comment/2`]);
    });

    test('is not read from a server that is neither the post’s nor the community’s', async () => {
      const evil = 'https://evil.test/ctx';
      const server = peers({
        ...outbox(lemmyPage(510, { context: evil })),
        ...route(evil, collection(evil, [lemmyNote(1, `${lemmy}/post/510`)])),
      });
      await queue();
      await run(server.fetch);
      expect(await db().select().from(comments)).toEqual([]);
      expect(server.requests.some((request) => request.url === evil)).toBe(false);
      expect(await backfill()).toMatchObject({ state: 'done', posts: 1, note: expect.stringContaining('another server') });
    });
  });

  describe('a collection embedded in a post is read as strictly as one named by IRI', () => {
    const evil = 'https://evil.test';
    const forged = () =>
      lemmyNote(1, `${lemmy}/post/510`, { content: '<p>Forged</p>', source: { content: 'Forged', mediaType: 'text/markdown' } });
    const commentBodies = async () =>
      (await db().select({ apId: comments.apId, bodyMd: comments.bodyMd }).from(comments)).sort((a, b) => a.apId.localeCompare(b.apId));
    const requested = (server: ReturnType<typeof peers>, host: string) => server.requests.some((request) => request.url.startsWith(host));

    test('does not follow an external first page, with or without an id on the collection', async () => {
      for (const replies of [
        { type: 'OrderedCollection', first: `${evil}/page` },
        { type: 'OrderedCollection', id: `${lemmy}/post/510/replies`, first: `${evil}/page` },
        { type: 'OrderedCollection', id: `${lemmy}/post/510/replies`, first: { type: 'OrderedCollectionPage', id: `${evil}/page` } },
      ]) {
        const server = peers({
          ...outbox(lemmyPage(510, { replies })),
          ...route(`${evil}/page`, { type: 'OrderedCollectionPage', id: `${evil}/page`, orderedItems: [forged()] }),
        });
        await rejoin();
        await run(server.fetch);
        expect(await commentBodies()).toEqual([]);
        expect(requested(server, evil)).toBe(false);
        expect(await backfill()).toMatchObject({ state: 'done', comments: 0 });
      }
    });

    test('does not read a collection whose id is on another server, nor follow an external next page', async () => {
      const elsewhereId = peers({
        ...outbox(lemmyPage(510, { replies: { type: 'OrderedCollection', id: `${evil}/c`, orderedItems: [forged()] } })),
      });
      await queue();
      await run(elsewhereId.fetch);
      expect(await commentBodies()).toEqual([]);
      expect(await backfill()).toMatchObject({ state: 'done', note: expect.stringContaining('another server') });

      const pagedUrl = `${lemmy}/post/510/page1`;
      const paged = peers({
        ...outbox(lemmyPage(510, { replies: pagedUrl })),
        ...route(pagedUrl, { type: 'OrderedCollectionPage', id: pagedUrl, orderedItems: [], next: `${evil}/page2` }),
        ...route(`${evil}/page2`, { type: 'OrderedCollectionPage', id: `${evil}/page2`, orderedItems: [forged()] }),
      });
      await rejoin();
      await run(paged.fetch);
      expect(await commentBodies()).toEqual([]);
      expect(requested(paged, evil)).toBe(false);
    });

    test('still stores the comments it embeds itself, and pages on the post’s or the community’s server', async () => {
      const second = lemmyNote(2, `${lemmy}/comment/1`);
      const page = `${lab}/replies/1`;
      const server = peers({
        ...outbox(
          lemmyPage(510, {
            replies: {
              type: 'OrderedCollection',
              first: { type: 'OrderedCollectionPage', orderedItems: [lemmyNote(1, `${lemmy}/post/510`)], next: page },
            },
          }),
        ),
        ...route(page, { type: 'OrderedCollectionPage', id: page, orderedItems: [second] }),
      });
      await queue();
      await run(server.fetch);
      expect((await commentBodies()).map((row) => row.apId)).toEqual([`${lemmy}/comment/1`, `${lemmy}/comment/2`]);
    });

    test('takes an object embedded in a page as served by the page’s origin, not the post’s', async () => {
      // carol's post lives on elsewhere.test; its replies are an inline collection whose first page the community serves.
      const post = lemmyPage(9, {
        id: `${elsewhere}/post/9`,
        attributedTo: carol,
        replies: { type: 'OrderedCollection', first: `${lab}/replies/1` },
      });
      const genuine = lemmyNote(7, `${elsewhere}/post/9`, {
        id: `${elsewhere}/comment/7`,
        attributedTo: carol,
        content: '<p>As carol wrote it</p>',
        source: { content: 'As carol wrote it', mediaType: 'text/markdown' },
      });
      const server = peers({
        ...route(`${lab}/outbox`, collection(`${lab}/outbox`, [`${elsewhere}/post/9`])),
        ...route(`${elsewhere}/post/9`, post),
        // The community's page types carol's comment in with other words; only her server speaks for her.
        ...route(`${lab}/replies/1`, {
          type: 'OrderedCollectionPage',
          id: `${lab}/replies/1`,
          orderedItems: [{ ...genuine, content: '<p>Forged</p>', source: { content: 'Forged', mediaType: 'text/markdown' } }],
        }),
        ...route(`${elsewhere}/comment/7`, genuine),
      });
      await queue();
      await run(server.fetch);
      expect(await commentBodies()).toEqual([{ apId: `${elsewhere}/comment/7`, bodyMd: 'As carol wrote it' }]);
      expect(requested(server, `${elsewhere}/comment/7`)).toBe(true);
    });
  });

  test('stops before its lease ends, keeps what it stored, settles while it still owns the row, and is carried on', async () => {
    let now = new Date(Date.now() + 60_000);
    const server = peers({ ...featured(lemmyPage(550)), ...outbox(lemmyPage(551)) });
    // The featured collection is slow: by the time it answers the lease is nearly over.
    const slow: typeof server.fetch = async (url, init) => {
      const answer = await server.fetch(url, init);
      if (String(url) === `${lab}/featured`) now = new Date(now.getTime() + backfillLimits.leaseMs - backfillLimits.settleMarginMs);
      return answer;
    };
    await queue();
    expect(await run(slow, { now: () => now, maxRuns: 1 })).toBe(1);
    expect(await backfill()).toMatchObject({ state: 'pending', posts: 1, note: expect.stringContaining('end of its lease') });
    expect(await postIds()).toContain(`${lemmy}/post/550`);
    expect(await postIds()).not.toContain(`${lemmy}/post/551`);
    expect(server.requests.some((request) => request.url === `${lab}/outbox`)).toBe(false);

    expect(await run(server.fetch, { now: () => now })).toBe(1);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 2 });
    expect(await postIds()).toContain(`${lemmy}/post/551`);
  });

  test('is tried again when the outbox is down, and fails for good after the last try', async () => {
    const server = peers({ [`${lab}/outbox`]: { status: 503 } });
    let now = new Date(Date.now() + 60_000);
    const clock = () => now;
    await queue();
    for (const [attempt, wait] of backfillLimits.retryAfterMs.entries()) {
      expect(await run(server.fetch, { now: clock })).toBe(1);
      expect(await backfill()).toMatchObject({ state: 'pending', attempts: attempt + 1, note: expect.stringContaining('outbox') });
      // Not due before its wait.
      now = new Date(now.getTime() + wait - 1000);
      expect(await run(server.fetch, { now: clock })).toBe(0);
      now = new Date(now.getTime() + 2000);
    }
    expect(await run(server.fetch, { now: clock })).toBe(1);
    expect(await backfill()).toMatchObject({ state: 'failed', attempts: backfillLimits.retryAfterMs.length + 1 });
    expect(await run(server.fetch, { now: clock })).toBe(0);
  });

  test('ends quietly when the community is gone, and marks it deleted', async () => {
    await queue();
    expect(await run(stubFetch({ [lab]: { status: 410, body: { type: 'Tombstone', id: lab } } }).fetch)).toBe(1);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 0, note: expect.stringContaining('gone') });
    expect((await db().select().from(actors).where(eq(actors.id, world.peers.lab.id)))[0]?.deletedAt).toBeInstanceOf(Date);
  });

  test('keeps going when the featured collection is not there, and refuses what is not in the community', async () => {
    const server = peers({
      [`${lab}/featured`]: { status: 404 },
      ...outbox(
        lemmyPage(540),
        lemmyPage(541, { audience: `${lemmy}/c/other`, to: [`${lemmy}/c/other`] }),
        lemmyPage(542, { sensitive: true }),
      ),
    });
    await queue();
    await run(server.fetch);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1, note: expect.stringContaining('featured') });
    expect(await postIds()).toContain(`${lemmy}/post/540`);
    expect(await postIds()).not.toContain(`${lemmy}/post/541`);
    expect(await postIds()).not.toContain(`${lemmy}/post/542`);
  });

  // FN1 (review 2): the backfill unwrapped each listed Create, Update and Announce before the
  // visibility rule ran, so a followers-only Create carrying a Page that names Public was stored
  // as a public post. Every layer that carries the post or comment must be public too.
  test('refuses a post or comment when any Create, Update or Announce carrying it is not public', async () => {
    const followersOnly = { to: [`${lab}/followers`], cc: [] };
    const hidden = (activity: Json): Json => ({ ...activity, ...followersOnly });
    const contextUrl = `${lemmy}/post/565/context`;
    const server = peers({
      ...route(
        `${lab}/outbox`,
        collection(`${lab}/outbox`, [
          hidden(createOf(lemmyPage(560))), // in its Create alone
          announceOf(lab, activityId(lemmy, 'announce-561'), hidden(createOf(lemmyPage(561)))),
          hidden(announceOf(lab, activityId(lemmy, 'announce-562'), createOf(lemmyPage(562)))),
          hidden({ ...createOf(lemmyPage(563)), id: activityId(lemmy, 'update-563'), type: 'Update' }),
          hidden({ ...createOf(lemmyPage(564)), object: `${lemmy}/post/564` }), // by IRI: the Page is read from its origin
          createOf(lemmyPage(565, { context: contextUrl })),
        ]),
      ),
      ...route(`${lemmy}/post/564`, lemmyPage(564)),
      ...route(
        contextUrl,
        collection(contextUrl, [hidden(createOf(lemmyNote(1, `${lemmy}/post/565`))), createOf(lemmyNote(2, `${lemmy}/post/565`))]),
      ),
    });
    await queue();
    await run(server.fetch);

    for (const n of [560, 561, 562, 563, 564]) expect(await postIds()).not.toContain(`${lemmy}/post/${n}`);
    expect(await postIds()).toContain(`${lemmy}/post/565`);
    expect((await db().select({ apId: comments.apId }).from(comments)).map((row) => row.apId)).toEqual([`${lemmy}/comment/2`]);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1, comments: 1 });
  });
});

describe('the public listing of the community’s server', () => {
  const shore = 'https://shore.example';
  const ida = `${shore}/u/ida`;
  const post = `${lemmy}/post/600`;
  type Votes = [up: unknown, down: unknown];
  const counts = ([upvotes, downvotes]: Votes) => ({ upvotes, downvotes });
  const community = { id: 5, actor_id: lab };
  const state = { published: '2026-11-01T11:00:00Z', removed: false, deleted: false };

  const listedPost = (apId: string, votes: Votes, extra: Json = {}) => ({
    post: { ap_id: apId, ...state, published: '2026-11-01T10:00:00Z', ...extra },
    community,
    counts: counts(votes),
  });
  /** A listed comment; `path` holds the ids from the top of the thread down to its own. */
  const listedComment = (apId: string, path: number[], votes: Votes = [1, 0], extra: Json = {}, on = post) => ({
    comment: { ap_id: apId, path: [0, ...path].join('.'), content: 'As the listing has it', ...state, ...extra },
    post: { ap_id: on },
    community,
    counts: counts(votes),
  });
  const pageUrl = (kind: 'post' | 'comment', page: number, api = '/api/v3', limit = 50) =>
    `${lemmy}${api}/${kind}/list?community_name=lab&type_=All&sort=New${kind === 'comment' ? '&community_id=5' : ''}&limit=${limit}&page=${page}`;
  /** One page of each list, newest first, then an empty one. */
  const listing = (posts: unknown[], comments: unknown[], api?: string) => ({
    ...route(pageUrl('post', 1, api), { posts }),
    ...route(pageUrl('post', 2, api), { posts: [] }),
    ...route(pageUrl('comment', 1, api), { comments }),
    ...route(pageUrl('comment', 2, api), { comments: [] }),
  });
  /** What ida's server serves for her comment `n`. */
  const herNote = (n: number, inReplyTo: string, extra: Json = {}) =>
    route(`${shore}/comment/${n}`, lemmyNote(n, inReplyTo, { id: `${shore}/comment/${n}`, attributedTo: ida, ...extra }));
  const herServer = {
    ...route(ida, actorDocument('shore.example', 'ida', { publicKeyPem })),
    ...nodeInfoRoutes('shore.example', 'lemmy'),
  };
  const serve = (routes: Parameters<typeof peers>[0]) => peers({ ...outbox(lemmyPage(600)), ...herServer, ...routes });

  const tally = async (apId: string) => {
    const columns = { up: posts.upvotes, down: posts.downvotes };
    const [found] = await db().select(columns).from(posts).where(eq(posts.apId, apId));
    const [comment] = await db().select({ up: comments.upvotes, down: comments.downvotes }).from(comments).where(eq(comments.apId, apId));
    return found ?? comment;
  };
  const stored = async () =>
    (await db().select({ apId: comments.apId, bodyMd: comments.bodyMd }).from(comments).orderBy(comments.id)).map(
      ({ apId, bodyMd }) => `${apId}: ${bodyMd}`,
    );
  const asked = (server: ReturnType<typeof peers>, url: string) => server.requests.filter((request) => request.url === url).length;

  test('stores the comments it names, parents first, each from its own server, with the votes the source counts', async () => {
    const server = serve({
      ...listing(
        [listedPost(post, [40, 3])],
        [
          listedComment(`${shore}/comment/12`, [70, 71, 72], [2, 0]),
          listedComment(`${lemmy}/comment/11`, [70, 71], [5, 1]),
          listedComment(`${shore}/comment/10`, [70], [9, 0]),
        ],
      ),
      ...herNote(10, post),
      ...route(`${lemmy}/comment/11`, lemmyNote(11, `${shore}/comment/10`)),
      ...herNote(12, `${lemmy}/comment/11`),
    });
    await queue();
    // One run for the posts and their votes, one for the comments, with the other communities' turns in between.
    expect(await run(server.fetch, { maxRuns: 1 })).toBe(1);
    expect(await backfill()).toMatchObject({ state: 'pending', attempts: backfillLimits.postRuns, posts: 1, comments: 0 });
    expect(await tally(post)).toEqual({ up: 40, down: 3 });
    expect(await run(server.fetch)).toBe(1);

    expect(await stored()).toEqual([
      `${shore}/comment/10: Comment 10`,
      `${lemmy}/comment/11: Comment 11`,
      `${shore}/comment/12: Comment 12`,
    ]);
    expect(await tally(`${shore}/comment/10`)).toEqual({ up: 9, down: 0 });
    expect(await tally(`${lemmy}/comment/11`)).toEqual({ up: 5, down: 1 });
    expect(await backfill()).toMatchObject({
      state: 'done',
      posts: 1,
      comments: 3,
      note: expect.stringContaining('vote totals of 1 posts and 3 comments'),
    });
    expect(await db().select().from(votes)).toEqual([]);
    // Lists are asked for as anyone would, objects as the instance.
    const page = server.requests.find((request) => request.url === pageUrl('comment', 1));
    expect(page?.headers.get('accept')).toBe('application/json');
    expect(page?.headers.has('signature')).toBe(false);

    // Joined again: only the lists are read, and a total that fell at the source, or that votes here have passed, stays.
    await rejoin();
    const again = serve({
      ...listing([listedPost(post, [50, 1])], [listedComment(`${shore}/comment/10`, [70], [1, 4])]),
    });
    expect(await run(again.fetch)).toBe(1);
    expect(await tally(post)).toEqual({ up: 50, down: 3 });
    expect(await tally(`${shore}/comment/10`)).toEqual({ up: 9, down: 4 });
    expect(again.requests.filter((request) => /\/(comment|post)\/\d+$/.test(request.url))).toEqual([]);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 0, comments: 0 });
  });

  test('is believed for nothing but totals of this community’s objects and ids to ask for', async () => {
    const other = await seedPost(world.instances.lemmy, world.peers.fake, world.peers.lemmyuser, { apId: `${lemmy}/post/700` });
    const ours = await seedPost(world.instances.local, world.peers.lab, world.alice, { apId: 'https://fed-b.test/ap/post/ours' });
    const server = serve({
      ...listing(
        [
          listedPost(post, [-4, 2]),
          listedPost(world.t2.apId, [1e12, 0]),
          listedPost(other.apId, [90, 0]),
          listedPost(ours.apId, [90, 0]),
          { nonsense: true },
        ],
        [
          { ...listedComment(`${shore}/comment/27`, [92]), community: { id: 6, actor_id: `${lemmy}/c/other` } }, // not of this community
          listedComment(`${shore}/comment/26`, [91]), // her server has it on another post
          listedComment(`${shore}/comment/25`, [90], [1, 0], {}, other.apId), // a post of another community
          listedComment(`${shore}/comment/24`, [82, 84]), // its parent is not to be had
          listedComment(`${shore}/comment/23`, [82, 83], [1, 0], { removed: true }),
          listedComment(`${shore}/comment/22`, [82], [1, 0], { deleted: true }),
          listedComment(`${shore}/comment/21`, [81], [1.5, 'many']),
        ],
      ),
      ...herNote(21, post),
      ...herNote(26, world.t2.apId),
    });
    await queue();
    await run(server.fetch);
    expect(await tally(post)).toEqual({ up: 0, down: 0 });
    expect(await tally(world.t2.apId)).toEqual({ up: 0, down: 0 });
    expect(await tally(other.apId)).toEqual({ up: 0, down: 0 });
    expect(await tally(ours.apId)).toEqual({ up: 0, down: 0 });
    expect(await stored()).toEqual([`${shore}/comment/21: Comment 21`]);
    expect(await tally(`${shore}/comment/21`)).toEqual({ up: 0, down: 0 });
    for (const n of [22, 23, 24, 25, 27]) expect(asked(server, `${shore}/comment/${n}`)).toBe(0);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1, comments: 1 });
  });

  test('stops at its limits: comments of a post, comments listed, and what is older than the posts', async () => {
    const page = (n: number, from: number, published = state.published) =>
      route(pageUrl('comment', n), {
        comments: [from, from - 1].map((id) => listedComment(`${shore}/comment/${id}`, [id], [1, 0], { published })),
      });
    const notes = Object.assign({}, ...[1, 2, 3, 4, 5, 6].map((n) => herNote(n, post))) as Parameters<typeof peers>[0];
    const routes = { ...listing([listedPost(post, [1, 0])], []), ...notes, ...page(1, 6), ...page(2, 4), ...page(3, 2) };
    const ids = async () => (await stored()).map((line) => /comment\/(\d+)/.exec(line)?.[1]);

    await queue();
    await run(serve(routes).fetch, { limits: { ...backfillLimits, commentsPerPost: 2, comments: 4 } });
    // The four newest were listed, and the first two of them are the post's.
    expect(await ids()).toEqual(['3', '4']);

    await rejoin();
    const older = serve({ ...routes, ...page(2, 4, '2026-10-01T00:00:00Z') });
    await run(older.fetch);
    expect(asked(older, pageUrl('comment', 3))).toBe(0);
    expect(await ids()).toEqual(['3', '4', '5', '6']);
  });

  test('a run cut short is carried on where it stopped, for as long as that brings something', async () => {
    const all = [1, 2, 3, 4, 5, 6];
    const server = serve({
      ...listing([listedPost(post, [1, 0])], all.map((n) => listedComment(`${shore}/comment/${n}`, [n])).reverse()),
      ...(Object.assign({}, ...all.slice(1).map((n) => herNote(n, post))) as Parameters<typeof peers>[0]),
      ...route(`${shore}/comment/1`, { ...lemmyNote(1, post), id: `${shore}/other/1` }), // refused, once
    });
    await queue();
    // Most of a run's ten requests go to the community, its collections and its lists; the rest to comments and their author.
    const ran = await run(server.fetch, { limits: { ...backfillLimits, requests: 10 } });
    expect(ran).toBeGreaterThan(2);
    expect(await stored()).toHaveLength(5);
    for (const n of all) expect(asked(server, `${shore}/comment/${n}`)).toBe(1);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1, comments: 5 });

    // One that stores nothing new is not carried on.
    await rejoin();
    expect(await run(server.fetch, { limits: { ...backfillLimits, requests: 2 } })).toBe(1);
    expect(await backfill()).toMatchObject({ state: 'done', note: expect.stringContaining('stopped at 2 requests') });
  });

  test('a run whose time is over before the lists are read is tried again, not taken for done', async () => {
    const server = serve({
      ...listing([listedPost(post, [1, 0])], [listedComment(`${shore}/comment/1`, [1])]),
      ...herNote(1, post),
    });
    let now = new Date(Date.now() + 60_000);
    const slow: typeof server.fetch = async (url, init) => {
      const answer = await server.fetch(url, init);
      if (String(url) === pageUrl('comment', 1)) now = new Date(now.getTime() + backfillLimits.leaseMs - backfillLimits.settleMarginMs);
      return answer;
    };
    await queue();
    await run(slow, { now: () => now });
    expect(await backfill()).toMatchObject({
      state: 'pending',
      attempts: backfillLimits.postRuns + 1,
      comments: 0,
      note: expect.stringContaining('end of its lease'),
    });

    now = new Date(now.getTime() + backfillLimits.retryAfterMs[0]!);
    await run(server.fetch, { now: () => now });
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1, comments: 1 });
  });

  test('a stopping worker asks for nothing more, and the next one takes the backfill up', async () => {
    const lists = listing(
      [listedPost(post, [1, 0])],
      [2, 1].map((n) => listedComment(`${shore}/comment/${n}`, [n])),
    );
    const server = serve({ ...lists, ...herNote(1, post), ...herNote(2, post) });
    const stop = new AbortController();
    const stopping: typeof server.fetch = (url, init) => {
      if (String(url) === `${shore}/comment/1`) stop.abort();
      return server.fetch(url, init);
    };
    await queue();
    await run(stopping, { signal: stop.signal });
    expect(server.requests.at(-1)?.url).toBe(`${shore}/comment/1`);
    expect(await backfill()).toMatchObject({
      state: 'pending',
      attempts: backfillLimits.postRuns, // the run it had begun is given back
      note: 'interrupted by the worker stopping',
    });

    await run(server.fetch);
    expect(await stored()).toHaveLength(2);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1, comments: 2 });
  });

  test('is read at PieFed’s address too, in smaller pages when one is too large', async () => {
    const api = '/api/alpha';
    await writer().update(instances).set({ software: 'piefed', updatedAt: new Date() }).where(eq(instances.id, world.instances.lemmy.id));
    const server = serve({
      ...listing([listedPost(post, [7, 0])], [], api),
      ...route(pageUrl('comment', 1, api), { comments: [], padding: 'x'.repeat(600 * 1024) }),
      ...route(pageUrl('comment', 1, api, 10), { comments: [listedComment(`${shore}/comment/10`, [70])] }),
      ...route(pageUrl('comment', 2, api, 10), { comments: [] }),
      ...herNote(10, post),
    });
    // The stub cuts nothing, so do as safeFetch does at the limit.
    const cut: typeof server.fetch = async (url, init) => {
      const answer = await server.fetch(url, init);
      return answer.body.length > 512 * 1024 ? { ...answer, truncated: true as const } : answer;
    };
    await queue();
    await run(cut);
    expect(await tally(post)).toEqual({ up: 7, down: 0 });
    expect(await stored()).toEqual([`${shore}/comment/10: Comment 10`]);
  });

  test('falls back to the comments a post offers itself, once, when there is no listing or it is broken', async () => {
    const contextUrl = `${post}/context`;
    const offered = {
      ...outbox(lemmyPage(600, { context: contextUrl })),
      ...route(contextUrl, collection(contextUrl, [lemmyNote(1, post)])),
    };
    const broken = serve({ ...offered, ...listing([listedPost(post, [4, 0])], []), ...route(pageUrl('comment', 1), { comments: 'none' }) });
    await queue();
    await run(broken.fetch);
    expect(await stored()).toEqual([`${lemmy}/comment/1: Comment 1`]);
    expect(await backfill()).toMatchObject({ state: 'done', comments: 1, note: expect.stringContaining('comment listing') });

    await writer().update(instances).set({ software: 'mbin', updatedAt: new Date() }).where(eq(instances.id, world.instances.lemmy.id));
    const unknown = serve(offered);
    await rejoin();
    await run(unknown.fetch);
    expect(unknown.requests.some((request) => request.url.includes('/api/'))).toBe(false);
    expect(await backfill()).toMatchObject({ state: 'done', note: expect.stringContaining('no public listing to read (mbin)') });

    // A listing that works is all that is read.
    await writer().update(instances).set({ software: 'lemmy', updatedAt: new Date() }).where(eq(instances.id, world.instances.lemmy.id));
    const working = serve({ ...offered, ...listing([listedPost(post, [4, 0])], []) });
    await rejoin();
    await run(working.fetch);
    expect(asked(working, contextUrl)).toBe(0);
  });

  test('a host that asks to slow down is asked nothing more, and the backfill comes back later', async () => {
    const lists = listing(
      [listedPost(post, [1, 0])],
      [2, 1].map((n) => listedComment(`${shore}/comment/${n}`, [n])),
    );
    const busy = serve({ ...lists, [`${shore}/comment/1`]: { status: 429 }, ...herNote(2, post) });
    let now = new Date(Date.now() + 60_000);
    await queue();
    await run(busy.fetch, { now: () => now });
    expect(asked(busy, `${shore}/comment/2`)).toBe(0);
    expect(await backfill()).toMatchObject({
      state: 'pending',
      attempts: backfillLimits.postRuns + 1,
      note: expect.stringContaining('asked to slow down by shore.example'),
    });

    now = new Date(now.getTime() + backfillLimits.retryAfterMs[0]!);
    await run(serve({ ...lists, ...herNote(1, post), ...herNote(2, post) }).fetch, { now: () => now });
    expect(await stored()).toHaveLength(2);
    expect(await backfill()).toMatchObject({ state: 'done', comments: 2 });
  });

  test('one that asks to slow down while the posts are read has its wait before the comments', async () => {
    const theirs = `${shore}/post/1`;
    const server = serve({
      ...route(`${lab}/outbox`, collection(`${lab}/outbox`, [createOf(lemmyPage(600)), theirs])),
      ...listing([listedPost(post, [1, 0])], []),
      [theirs]: { status: 429 },
    });
    const now = new Date(Date.now() + 60_000);
    await queue();
    expect(await run(server.fetch, { now: () => now })).toBe(1);
    expect(await backfill()).toMatchObject({
      state: 'pending',
      attempts: backfillLimits.postRuns,
      posts: 1,
      nextAttemptAt: new Date(now.getTime() + backfillLimits.retryAfterMs[0]!),
    });
  });

  test('what a server that was down kept from us is fetched by a later run, and nothing else is', async () => {
    const lists = listing(
      [listedPost(post, [1, 0])],
      [listedComment(`${shore}/comment/2`, [1, 2]), listedComment(`${shore}/comment/1`, [1]), listedComment(`${lemmy}/comment/3`, [3])],
    );
    const third = route(`${lemmy}/comment/3`, lemmyNote(3, post));
    let now = new Date(Date.now() + 60_000);
    await queue();
    await run(serve({ ...lists, ...third, [`${shore}/comment/1`]: { status: 503 } }).fetch, { now: () => now });
    expect(await stored()).toEqual([`${lemmy}/comment/3: Comment 3`]);
    expect(await backfill()).toMatchObject({
      state: 'pending',
      comments: 1,
      note: expect.stringContaining('1 objects could not be reached'),
    });

    now = new Date(now.getTime() + backfillLimits.retryAfterMs[0]!);
    const up = serve({ ...lists, ...third, ...herNote(1, post), ...herNote(2, `${shore}/comment/1`) });
    await run(up.fetch, { now: () => now });
    expect(await stored()).toHaveLength(3);
    expect(asked(up, `${lemmy}/comment/3`)).toBe(0);
    expect(await backfill()).toMatchObject({ state: 'done', comments: 3 });
  });

  test('a busy community’s new posts do not keep it from its comments', async () => {
    let reads = 0;
    const server = serve({ ...listing([listedPost(post, [1, 0])], [listedComment(`${shore}/comment/1`, [1])]), ...herNote(1, post) });
    const busy: typeof server.fetch = async (url, init) => {
      if (String(url) !== `${lab}/outbox`) return server.fetch(url, init);
      reads += 1;
      return peers(outbox(lemmyPage(600), ...Array.from({ length: reads }, (_, n) => lemmyPage(601 + n)))).fetch(url, init);
    };
    await queue();
    expect(await run(busy)).toBe(2);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 3, comments: 1 });
  });

  test('a community that never runs out of new things is given up on at a join’s limits, and so is a host it points at', async () => {
    const victim = 'https://victim.example';
    let made = 1000;
    let asks = 0;
    const real = new Set<string>();
    const endless: ReturnType<typeof peers>['fetch'] = async (url, init) => {
      const href = String(url);
      const fresh = () => (made += 1);
      if (href === `${lab}/outbox`) {
        const theirs = Array.from({ length: 5 }, () => `${victim}/post/${fresh()}`);
        const items = [createOf(lemmyPage(600)), ...theirs, ...Array.from({ length: 50 }, () => createOf(lemmyPage(fresh())))];
        return peers(route(href, collection(href, items))).fetch(url, init);
      }
      if (href === pageUrl('comment', 1)) {
        const entries = Array.from({ length: 40 }, () => {
          const n = fresh();
          if (n % 2) return listedComment(`${victim}/comment/${n}`, [n]);
          real.add(`${shore}/comment/${n}`);
          return listedComment(`${shore}/comment/${n}`, [n]);
        });
        return server
          .fetch(url, init)
          .then((answer) => ({ ...answer, status: 200, body: new TextEncoder().encode(JSON.stringify({ comments: entries })) }));
      }
      // Real posts, of a community that is not this one.
      if (href.startsWith(`${victim}/post/`)) {
        const theirs = { id: href, attributedTo: `${victim}/u/vic`, audience: `${victim}/c/quiet`, to: [`${victim}/c/quiet`, PUBLIC] };
        asks += 1;
        return peers(route(href, lemmyPage(1, theirs))).fetch(url, init);
      }
      if (real.has(href)) return peers(herNote(Number(href.split('/').at(-1)), post)).fetch(url, init);
      return server.fetch(url, init);
    };
    const server = serve({ ...listing([listedPost(post, [1, 0])], []) });
    const { postRuns, commentRuns } = backfillLimits;

    // Cut short by its requests every time, and always with something to show for it.
    const limits = { ...backfillLimits, posts: 5, requests: 16, hostRefusals: 3 };
    await queue();
    expect(await run(endless, { limits })).toBe(1 + commentRuns);
    expect(await backfill()).toMatchObject({ state: 'done', attempts: postRuns + commentRuns, posts: 5 });
    expect(asks + server.requests.filter((request) => request.url.startsWith(victim)).length).toBe(3);
    expect((await backfill())?.note).toContain('left alone: victim.example');

    // Joined again: here the comments of all its runs together stop it first.
    await rejoin();
    const before = (await stored()).length;
    await run(endless, { limits: { ...limits, requests: 14, comments: 20 } });
    expect((await stored()).length - before).toBe(20);
    expect(await backfill()).toMatchObject({
      state: 'done',
      posts: 5,
      comments: 20,
      note: expect.stringContaining('stopped at 20 comments'),
    });
  });

  test('a community joined while another’s backfill runs is taken up at once', async () => {
    const other = world.peers.fake;
    const otherState = async () => (await db().select().from(backfills).where(eq(backfills.communityId, other.id)))[0]?.state;
    const server = serve({ [other.apId]: { status: 410, body: { type: 'Tombstone', id: other.apId } } });
    const slow: typeof server.fetch = async (url, init) => {
      if (String(url) === lab) {
        await tx((t) => queueBackfill(t, other.id));
        await expect.poll(otherState).toBe('done');
      }
      return server.fetch(url, init);
    };
    await queue();
    expect(await run(slow)).toBe(2);
  });

  test('when a claim fails, the job fails once the runs in progress have ended', async () => {
    const server = serve({});
    let broken = false;
    const now = () => {
      if (broken) {
        broken = false;
        throw new Error('no clock');
      }
      return new Date(Date.now() + 60_000);
    };
    const slow: typeof server.fetch = async (url, init) => {
      if (String(url) === `${lab}/outbox`) {
        broken = true;
        await expect.poll(() => broken).toBe(false);
      }
      return server.fetch(url, init);
    };
    await queue();
    await expect(run(slow, { now })).rejects.toThrow('no clock');
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1 });
  });

  test('a listing that is down three times leaves the comments their runs', async () => {
    const lists = listing([listedPost(post, [1, 0])], [listedComment(`${shore}/comment/1`, [1])]);
    let down = 3;
    const server = serve({ ...lists, ...herNote(1, post) });
    const failing: typeof server.fetch = async (url, init) =>
      String(url) === pageUrl('post', 1) && down-- > 0 ? { ...(await server.fetch(url, init)), status: 429 } : server.fetch(url, init);
    let now = new Date(Date.now() + 60_000);
    await queue();
    for (const attempts of [3, 4, 5]) {
      await run(failing, { now: () => now });
      expect(await backfill()).toMatchObject({ state: 'pending', attempts, posts: 1, comments: 0 });
      now = new Date(now.getTime() + 60 * 60 * 1000);
    }
    await run(failing, { now: () => now });
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1, comments: 1 });
  });

  test('a host whose objects this site’s own rules refuse is not left alone for it', async () => {
    const theirs = (n: number, extra: Json = {}) => lemmyPage(n, { id: `${shore}/post/${n}`, attributedTo: ida, ...extra });
    const pages = [theirs(1, { sensitive: true }), theirs(2, { sensitive: true }), theirs(3, { sensitive: true }), theirs(4)];
    const server = serve({
      ...route(
        `${lab}/outbox`,
        collection(
          `${lab}/outbox`,
          pages.map(({ id }) => id),
        ),
      ),
      ...Object.fromEntries(pages.map((page) => [page.id, { body: page }])),
    });
    await queue();
    await run(server.fetch, { limits: { ...backfillLimits, hostRefusals: 2 } });
    expect(await postIds()).toContain(`${shore}/post/4`);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1, note: expect.not.stringContaining('left alone') });
  });

  test('an id the database could not hold is passed over, and a note is made to fit', async () => {
    const bad = [`${shore}/comment/\u0000`, `${shore}/comment/\ud800`, `${shore}/comment/\u0007`];
    const server = serve({
      ...route(`${lab}/outbox`, collection(`${lab}/outbox`, [`${shore}/post/\u0000`, createOf(lemmyPage(600))])),
      ...listing(
        [listedPost(`${shore}/post/\u0000`, [1, 0]), listedPost(post, [4, 0])],
        [...bad.map((id, n) => listedComment(id, [n + 2])), listedComment(`${shore}/comment/1`, [1])],
      ),
      ...herNote(1, post),
    });
    await queue();
    await run(server.fetch);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1, comments: 1 });
    expect(await tally(post)).toEqual({ up: 4, down: 0 });

    const wordy: typeof server.fetch = (url, init) =>
      String(url) === `${lab}/outbox` ? Promise.reject(new Error('no\u0000'.repeat(2000))) : server.fetch(url, init);
    await rejoin();
    await run(wordy);
    const settled = await backfill();
    expect(settled).toMatchObject({ state: 'pending', attempts: 1, note: expect.stringMatching(/outbox: nono/) });
    expect(settled?.note).toHaveLength(1000);
  });

  test('what falls due once every slot is idle is left for the job’s next run', async () => {
    const other = world.peers.fake;
    const server = stubFetch({ [lab]: { status: 410, body: { type: 'Tombstone', id: lab } } });
    await queue();
    const job = run(server.fetch, { idleMs: 1_000 });
    await expect.poll(async () => (await backfill())?.state).toBe('done');
    // The slot that ran it has looked once more by now; the others are in their pause.
    await new Promise((resolve) => setTimeout(resolve, 200));
    await tx((t) => queueBackfill(t, other.id));
    expect(await job).toBe(1);
  });

  test('a blocked server is asked for nothing', async () => {
    const [instance] = await writer().insert(instances).values({ domain: 'shore.example', origin: shore, local: false }).returning();
    await writer().insert(peerControls).values({ instanceId: instance!.id, blocked: true });
    const server = serve({ ...listing([listedPost(post, [1, 0])], [listedComment(`${shore}/comment/10`, [70])]), ...herNote(10, post) });
    await queue();
    await run(server.fetch);
    expect(server.requests.some((request) => request.url.startsWith(shore))).toBe(false);
    expect(await backfill()).toMatchObject({ state: 'done', posts: 1, comments: 0 });
  });

  test('what is older than the join is nobody’s news here, what is newer is, and nothing is sent', async () => {
    const mine = await seedComment(world.instances.local, world.t2, world.alice, { apId: 'https://fed-b.test/ap/comment/mine' });
    const joined = Date.now() - 60 * 60 * 1000;
    const published = new Date(joined - 60_000).toISOString();
    const mention = { tag: [{ type: 'Mention', href: world.alice.apId, name: '@alice@fed-b.test' }] };
    const server = serve({
      ...outbox(lemmyPage(2), lemmyPage(600, { published, ...mention })),
      ...listing(
        [listedPost(world.t2.apId, [1, 0])],
        [
          listedComment(`${shore}/comment/12`, [70, 72], [1, 0], { published: new Date().toISOString() }, world.t2.apId),
          listedComment(`${shore}/comment/10`, [70, 71], [1, 0], { published }, world.t2.apId),
          listedComment(mine.apId, [70], [30, 0], {}, world.t2.apId),
        ],
      ),
      ...herNote(10, mine.apId, { published, ...mention }),
      ...herNote(12, mine.apId, { published: new Date().toISOString() }),
    });
    await queue();
    await writer()
      .update(backfills)
      .set({ queuedAt: new Date(joined) });
    await run(server.fetch);
    expect(await stored()).toContain(`${shore}/comment/10: Comment 10`);
    expect(await tally(mine.apId)).toEqual({ up: 0, down: 0 });

    const events = (await outboxEvents()) as OutboxEvent[];
    expect(events.map(({ type }) => type)).toEqual(expect.arrayContaining(['post.created', 'comment.created', 'backfill.tallied']));
    for (const event of events) {
      for (const each of [noticeConsumer, deliveryConsumer]) {
        if ((each.events as readonly string[]).includes(event.type)) await tx((t) => each.handle(event as never, t));
      }
    }
    // The reply that came after, which its own delivery will find held already.
    const [reply] = await db()
      .select()
      .from(comments)
      .where(eq(comments.apId, `${shore}/comment/12`));
    const notices = await db().select().from(notifications);
    expect(notices).toMatchObject([{ kind: 'reply', recipientId: world.alice.id, commentId: reply!.id }]);
    expect(await db().select().from(deliveries)).toEqual([]);
  });
});
