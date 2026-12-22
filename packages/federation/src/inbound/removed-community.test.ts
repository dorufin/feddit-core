import { eq } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { removeCommunityAs, restoreCommunityAs } from '@feddit-core/core/communities/removal';
import { db } from '@feddit-core/core/db/read';
import { actors } from '@feddit-core/core/db/tables/actors';
import { comments, posts, votes } from '@feddit-core/core/db/tables/content';
import { inboxRaw } from '@feddit-core/core/db/tables/federation';
import { follows } from '@feddit-core/core/db/tables/follows';
import { communityModerators } from '@feddit-core/core/db/tables/moderation';
import { deliveries } from '@feddit-core/core/delivery/tables';
import { truncateAll } from '@feddit-core/core/testing/db';
import { admin, outboxEvents, seedAdmin, seedComment, seedPost } from '@feddit-core/core/testing/seed-az';
import { stubFetch } from '@feddit-core/core/testing/seed-fed-a';
import { deliverRow, seedInboundWorld } from '@feddit-core/core/testing/seed-fed-b';
import { tx } from '@feddit-core/core/tx/tx';
import { parseEvent } from '@feddit-core/schema/events';
import { consumer } from '../delivery/consumer.ts';
import { webfingerFor } from '../webfinger/serve.ts';
import { processRow } from './pipeline.ts';
import { resetKeyFetchBudget } from './throttle.ts';
import { activityId, addressedToCommunity, hosts, PUBLIC } from './test-support.ts';

// What another server sends once a site admin removed a community here: nothing of it is stored,
// but what takes content away still is, so that a restore does not bring it back.

const lemmy = 'https://lemmy.test';
const { spike, lab, lemmyuser, t1, t2 } = hosts;

let world: Awaited<ReturnType<typeof seedInboundWorld>>;
let by: ReturnType<typeof admin>;
beforeEach(async () => {
  await truncateAll();
  resetKeyFetchBudget();
  world = await seedInboundWorld();
  by = admin((await seedAdmin(world.instances.local, 'site_admin')).id);
});

/** Delivers `json` and says how the row ended. Nothing it names is fetched (a server's software may be asked for once). */
const deliver = async (json: Record<string, unknown>) => {
  const { fetch, requests } = stubFetch({});
  const { stored } = await deliverRow(json, (row) => processRow(row, { fetch }));
  expect(requests.map(({ url }) => url).filter((url) => !url.endsWith('/.well-known/nodeinfo'))).toEqual([]);
  return stored?.error ?? stored?.state;
};
const announce = (inner: object) => ({
  id: activityId(lemmy, 'announce'),
  type: 'Announce',
  actor: lab,
  to: [PUBLIC],
  cc: [`${lab}/followers`],
  object: inner,
});
const act = (type: string, community: string, object: unknown, actor: string = lemmyuser) => ({
  id: activityId(lemmy, type),
  type,
  actor,
  object,
  ...addressedToCommunity(community),
});
const page = (id: string, community: string, to = [community, PUBLIC]) => ({
  id,
  type: 'Page',
  attributedTo: lemmyuser,
  name: 'Fresh words',
  content: '<p>body</p>',
  published: '2026-11-09T10:00:00Z',
  audience: community,
  to,
});
const note = (id: string, inReplyTo: string, community: string) => ({
  id,
  type: 'Note',
  attributedTo: lemmyuser,
  inReplyTo,
  content: '<p>Fresh words</p>',
  audience: community,
  to: [PUBLIC],
  cc: [community],
});
const held = async () => ({
  posts: (await db().select({ title: posts.title, deleted: posts.deletedAt }).from(posts)).map((row) => row.title),
  comments: (await db().select({ id: comments.id }).from(comments)).length,
  votes: (await db().select({ id: votes.id }).from(votes)).length,
});

test('of a remote community: each follow here ends with an Undo(Follow) to its server, and nothing more is stored', async () => {
  expect(await removeCommunityAs(by, world.peers.lab.id)).toMatchObject({ ok: true, unfollowed: 1 });
  for (const event of (await outboxEvents()).map(parseEvent))
    if (event.type === 'follow.removed') await tx((t) => consumer.handle(event, t));
  expect((await db().select().from(deliveries)).map((row) => [row.inboxUrl, row.senderId, JSON.parse(row.body)])).toMatchObject([
    [
      world.peers.lab.inboxUrl,
      world.alice.id,
      { type: 'Undo', object: { type: 'Follow', id: 'https://fed-b.test/ap/activity/follow-lab', object: lab } },
    ],
  ]);

  const before = await held();
  const group = { id: lab, type: 'Group', preferredUsername: 'lab', name: 'Back again', inbox: `${lab}/inbox`, outbox: `${lab}/outbox` };
  const refused = `community.removed ${lab}`;
  expect(await deliver(announce(act('Create', lab, page(`${lemmy}/post/50`, lab))))).toBe(refused);
  expect(await deliver(announce(act('Create', lab, note(`${lemmy}/comment/50`, t2, lab))))).toBe(refused);
  expect(await deliver(announce(act('Update', lab, page(t2, lab))))).toBe(refused);
  expect(await deliver(announce(act('Like', lab, t2)))).toBe(refused);
  expect(await deliver(announce(page(`${lemmy}/post/51`, lab)))).toBe(refused);
  expect(await deliver(act('Update', lab, group, lab))).toBe(refused);
  expect(await deliver(announce(act('Update', lab, group)))).toBe(refused);
  expect(await deliver({ ...act('Add', lab, lemmyuser), target: `${lab}/moderators` })).toMatch(/^community\./);
  // Straight from the community's own server, which Mbin sends without an Announce.
  expect(await deliver(act('Create', lab, page(`${lemmy}/post/52`, lab)))).toBe('community.removed');
  expect(await held()).toEqual(before);
  const [row] = await db().select().from(actors).where(eq(actors.id, world.peers.lab.id));
  expect(row?.displayName).not.toBe('Back again');
  expect(await db().select().from(communityModerators).where(eq(communityModerators.communityId, world.peers.lab.id))).toEqual([]);
  expect((await db().select({ state: inboxRaw.state }).from(inboxRaw)).every((one) => one.state === 'skipped')).toBe(true);
});

test('of a remote community: what its server deletes meanwhile is deleted, so restoring it does not bring that back', async () => {
  const comment = await seedComment(world.instances.lemmy, world.t2, world.peers.lemmyuser, { apId: `${lemmy}/comment/1`, local: false });
  await removeCommunityAs(by, world.peers.lab.id);
  expect(await deliver(announce(act('Delete', lab, comment.apId)))).toBe('applied');
  // An edit that is no longer public withdraws the post.
  expect(await deliver(announce(act('Update', lab, page(t2, lab, [lab]))))).toBe('applied');
  // Taking it back is a new activity like any other.
  const undone = act('Delete', lab, comment.apId);
  expect(await deliver(announce(act('Undo', lab, undone)))).toBe(`community.removed ${lab}`);

  expect(await restoreCommunityAs(by, world.peers.lab.id)).toMatchObject({ ok: true });
  expect((await db().select().from(posts).where(eq(posts.apId, t2)))[0]?.deletedAt).not.toBeNull();
  expect((await db().select().from(comments).where(eq(comments.id, comment.id)))[0]?.deletedAt).not.toBeNull();
});

test('of a remote community: a deletion it announces from a third server is read there only when it is about content held of it', async () => {
  const { pfuser } = world.peers;
  const mine = await seedPost(world.instances.piefed, world.peers.lab, pfuser, { apId: 'https://piefed.test/post/7' });
  await removeCommunityAs(by, world.peers.lab.id);
  const deleted = (object: string) => ({ ...act('Delete', lab, object, pfuser.apId), id: activityId('https://piefed.test', 'delete') });
  // Not held, and held in another community: `deliver` fails on any request but a NodeInfo's.
  for (const object of ['https://piefed.test/post/unknown', t1])
    expect(await deliver(announce(deleted(object))), object).toBe(`community.removed ${lab}`);

  const real = deleted(mine.apId);
  const { fetch, requests } = stubFetch({ [real.id]: { body: real } });
  const { stored } = await deliverRow(announce(real), (row) => processRow(row, { fetch }));
  expect(stored).toEqual({ state: 'applied', error: null });
  expect(requests.map(({ url }) => url)).toContain(real.id);
  expect((await db().select().from(posts).where(eq(posts.id, mine.id)))[0]?.deletedAt).not.toBeNull();
});

test('of a community here: people elsewhere cannot post, comment, vote, join or report in it, and it is not found from outside', async () => {
  const account = 'acct:spike@fed-b.test';
  expect(await webfingerFor(db(), 'https://fed-b.test', account)).not.toBeNull();
  await removeCommunityAs(by, world.community.id);
  const before = await held();
  for (const activity of [
    act('Create', spike, page(`${lemmy}/post/60`, spike)),
    act('Create', spike, note(`${lemmy}/comment/60`, t1, spike)),
    act('Update', spike, page(t1, spike)),
    act('Like', spike, t1),
    act('Follow', spike, spike),
    { ...act('Flag', spike, t1), summary: 'spam' },
  ])
    expect(await deliver(activity), activity.type).toBe('community.removed');
  expect(await held()).toEqual(before);
  expect(await db().select().from(deliveries)).toEqual([]);
  expect((await db().select().from(follows).where(eq(follows.followeeId, world.community.id))).map((row) => row.followerId)).toEqual([
    world.peers.remoteFollower.id,
  ]);
  expect(await webfingerFor(db(), 'https://fed-b.test', account)).toBeNull();

  expect(await deliver(act('Delete', spike, t1))).toBe('applied');
  // The one thing still announced: servers that hold a copy learn that it was deleted.
  expect((await db().select().from(deliveries)).map((row) => [row.inboxUrl, JSON.parse(row.body)])).toMatchObject([
    ['https://mastodon.test/inbox', { type: 'Announce', object: { type: 'Delete', object: t1 } }],
  ]);
  await restoreCommunityAs(by, world.community.id);
  expect((await db().select().from(posts).where(eq(posts.apId, t1)))[0]?.deletedAt).not.toBeNull();
  expect(await webfingerFor(db(), 'https://fed-b.test', account)).not.toBeNull();
});
