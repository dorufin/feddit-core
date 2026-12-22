import type { Principal } from '@feddit-core/schema/authz';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { authorize } from '../authz/authorize.ts';
import { db } from '../db/read.ts';
import { follows } from '../db/tables/follows.ts';
import { modlog } from '../db/tables/moderation.ts';
import { outbox } from '../db/tables/outbox.ts';
import { writer } from '../db/write.ts';
import { defaultQuery } from '../directory/input.ts';
import { listCommunities } from '../directory/read.ts';
import { readFeed } from '../feeds/read.ts';
import { sidebarCommunities } from '../feeds/shell.ts';
import { readSyndication } from '../feeds/syndication.ts';
import { followAs } from '../follows/service.ts';
import { communityRemovals } from '../moderation/tables.ts';
import { readActivity } from '../profiles/read.ts';
import { findHeld } from '../resolve/local.ts';
import { savePostAs } from '../saves/saves.ts';
import { readSaved } from '../saves/read.ts';
import { truncateAll } from '../testing/db.ts';
import { clearHome, seedOnHome, seedSiteAccount } from '../testing/seed-home.ts';
import { grantFor, outboxEvents, seedBan, seedComment, seedModerator, seedPost, writeCounts } from '../testing/seed-az.ts';
import { seedFollow } from '../testing/seed-c1.ts';
import { person, remote, seedCommunityWorld } from '../testing/seed-f.ts';
import { seedActor } from '../testing/seed.ts';
import { Refused } from '../tx/refused.ts';
import { readCommunityPage } from './page.ts';
import { readRemoval, removeCommunity, removeCommunityAs, restoreCommunityAs } from './removal.ts';

beforeEach(truncateAll);

/** A community here (`news`) and one on another server (`tech`), each with a post, and people here and there in both. */
async function setup() {
  const world = await seedCommunityWorld();
  const { instances, people } = world;
  const news = await seedActor(instances.local, 'Group', 'news');
  const tech = await seedActor(instances.lemmy, 'Group', 'tech');
  const newsPost = await seedPost(instances.local, news, people.user);
  const techPost = await seedPost(instances.lemmy, tech, people.remoteUser);
  const admin = person(people.admin.id, 'admin');
  return { ...world, news, tech, newsPost, techPost, admin };
}

const followersOf = async (id: string) =>
  (await db().select({ id: follows.followerId }).from(follows).where(eq(follows.followeeId, id))).map((row) => row.id);

describe('who may', () => {
  test('only a site admin with two-factor removes or restores, and each refusal has its own code', async () => {
    const { people, news, tech, instances, admin } = await setup();
    await seedModerator(news, people.moderator, { role: 'owner' });
    const removed = await seedActor(instances.local, 'Group', 'closed');
    expect(await removeCommunityAs(admin, removed.id)).toMatchObject({ ok: true });
    const deleted = await seedActor(instances.lemmy, 'Group', 'gone', { deletedAt: new Date() });
    const before = await writeCounts();

    const refused: [string, Principal, string][] = [
      ['anonymous', { kind: 'anonymous' }, 'auth.required'],
      ['a member', person(people.user.id), 'auth.admin_required'],
      ['its owner', person(people.moderator.id), 'auth.admin_required'],
      ['an admin whose session has no admin role', person(people.admin.id), 'auth.admin_required'],
      ['an admin without two-factor', person(people.adminWithoutTwoFactor.id, 'admin'), 'admin.two_factor_required'],
      ['a peer', remote(people.remoteUser.id), 'auth.admin_required'],
    ];
    for (const [who, principal, reason] of refused) {
      expect(await removeCommunityAs(principal, news.id), who).toEqual({ ok: false, reason });
      expect(await restoreCommunityAs(principal, removed.id), who).toEqual({ ok: false, reason });
    }
    expect(await removeCommunityAs(admin, people.user.id)).toEqual({ ok: false, reason: 'target.not_found' });
    expect(await removeCommunityAs(admin, deleted.id)).toEqual({ ok: false, reason: 'community.deleted' });
    expect(await removeCommunityAs(admin, removed.id)).toEqual({ ok: false, reason: 'community.already_removed' });
    expect(await restoreCommunityAs(admin, news.id)).toEqual({ ok: false, reason: 'community.not_removed' });
    expect(await restoreCommunityAs(admin, people.user.id)).toEqual({ ok: false, reason: 'target.not_found' });
    expect(await removeCommunityAs(admin, news.id, { reason: 'x'.repeat(10_001) })).toEqual({ ok: false, reason: 'community.invalid' });
    expect(await removeCommunityAs(admin, news.id, { reason: 'a\u0000b' })).toEqual({ ok: false, reason: 'community.invalid' });
    expect(await writeCounts()).toEqual(before);
    expect(await authorize('community.remove', admin, { communityId: tech.id })).toMatchObject({
      ok: true,
      grant: { authority: { kind: 'site-admin', actorId: people.admin.id } },
    });
  });

  test('two removals at once: one is done, the other finds it done', async () => {
    const { tech, admin } = await setup();
    const grants = [
      await grantFor('community.remove', admin, { communityId: tech.id }),
      await grantFor('community.remove', admin, { communityId: tech.id }),
    ];
    const results = await Promise.allSettled(grants.map((grant) => removeCommunity(grant, {})));
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((result) => result.status === 'rejected')?.reason).toEqual(
      new Refused('community.remove', 'community.already_removed'),
    );
    expect((await outboxEvents()).filter((event) => (event as { type: string }).type === 'community.removed')).toHaveLength(1);
  });
});

describe('removing', () => {
  test('ends every follow by someone here, accepted or pending, each as a leave; the reason stays out of the modlog and the event', async () => {
    const { people, tech, news, admin } = await setup();
    await seedFollow(people.user, tech);
    await seedFollow(people.member, tech, 'pending');
    await seedFollow(people.user, news);
    const result = await removeCommunityAs(admin, tech.id, { reason: '  Scams  ' });
    expect(result).toMatchObject({ ok: true, unfollowed: 2 });

    expect(await db().select().from(communityRemovals)).toMatchObject([
      { communityId: tech.id, reason: 'Scams', removedBy: people.admin.id, removedAt: expect.any(Date) },
    ]);
    expect(await followersOf(tech.id)).toEqual([]);
    expect(await followersOf(news.id)).toEqual([people.user.id]);
    const events = await outboxEvents();
    const left = { type: 'follow.removed', followeeId: tech.id, followerLocal: true, followeeLocal: false, by: 'follower' };
    expect(events).toHaveLength(3);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ...left, followerId: people.user.id }),
        expect.objectContaining({ ...left, followerId: people.member.id }),
        {
          type: 'community.removed',
          v: 1,
          communityId: tech.id,
          adminId: people.admin.id,
          modlogId: result.ok && result.modlogId,
          removed: true,
        },
      ]),
    );
    const rows = await db().select().from(modlog);
    expect(rows).toMatchObject([
      { action: 'community.remove', communityId: tech.id, actorId: people.admin.id, reason: null, public: true },
    ]);
    expect(JSON.stringify([rows, events])).not.toContain('Scams');
  });

  test('a community here keeps its followers on other servers, so its restoration finds them', async () => {
    const { people, news, admin } = await setup();
    await seedFollow(people.user, news);
    await seedFollow(people.remoteUser, news);
    expect(await removeCommunityAs(admin, news.id)).toMatchObject({ ok: true, unfollowed: 1 });
    expect(await followersOf(news.id)).toEqual([people.remoteUser.id]);
  });
});

test('while removed it is found nowhere and takes no one; restored, everything is back but the follows', async () => {
  const w = await setup();
  const viewer = { actorId: w.people.user.id, siteRole: 'user' as const };
  const me = person(w.people.user.id);
  for (const community of [w.news, w.tech]) await seedFollow(w.people.user, community);
  for (const post of [w.newsPost, w.techPost]) expect(await savePostAs(me, { postId: post.id })).toMatchObject({ ok: true });
  await seedComment(w.instances.lemmy, w.techPost, w.people.user);

  /** Every list a member or a visitor could meet `community` in, by name. */
  const seen = async (community: { id: string; name: string; apId: string }, postId: string) => {
    const handle = community.id === w.tech.id ? 'tech@lemmy.test' : 'news';
    const lists = {
      home: (await readFeed({ feed: 'all', sort: 'new' }, null)).items.map((post) => post.id).includes(postId),
      subscribed: (await readFeed({ feed: 'subscribed', sort: 'new' }, viewer)).items.map((post) => post.id).includes(postId),
      saved: JSON.stringify(await readSaved(viewer)).includes(postId),
      profile: JSON.stringify(
        await readActivity(
          { personId: community.id === w.tech.id ? w.people.remoteUser.id : w.people.user.id, tab: 'posts', sort: 'new' },
          null,
        ),
      ).includes(postId),
      directory: JSON.stringify(await listCommunities({ ...defaultQuery, q: community.name }, null)).includes(community.id),
      sidebar: JSON.stringify(await sidebarCommunities(w.people.user.id)).includes(community.id),
      atom: (await readSyndication({ kind: 'community', handle })) !== null,
      page: (await readCommunityPage({ id: community.id }, viewer)) !== null,
      lookup: (await findHeld({ kind: 'url', url: community.apId })) !== null,
    };
    return Object.entries(lists).flatMap(([list, found]) => (found ? [list] : []));
  };
  const everywhere = ['home', 'subscribed', 'saved', 'profile', 'directory', 'sidebar', 'atom', 'page', 'lookup'];
  for (const [community, post] of [
    [w.news, w.newsPost],
    [w.tech, w.techPost],
  ] as const) {
    expect(await seen(community, post.id), community.name).toEqual(everywhere);
    expect(await removeCommunityAs(w.admin, community.id)).toMatchObject({ ok: true });
    expect(await seen(community, post.id), community.name).toEqual([]);
    expect(await followAs(me, community.id)).toEqual({ ok: false, reason: 'community.removed' });

    expect(await restoreCommunityAs(w.admin, community.id)).toMatchObject({ ok: true });
    expect(await seen(community, post.id), community.name).toEqual(
      everywhere.filter((list) => list !== 'subscribed' && list !== 'sidebar'),
    );
    expect(await followersOf(community.id)).toEqual([]);
    expect(await followAs(me, community.id)).toMatchObject({ ok: true });
  }
  expect((await db().select({ action: modlog.action }).from(modlog)).map((row) => row.action)).toEqual([
    'community.remove',
    'community.restore',
    'community.remove',
    'community.restore',
  ]);
});

test('restoring one that is on Home has the site join it again; without its account, or when it may not, it is restored all the same', async () => {
  const { people, tech, news, admin } = await setup();
  const again = async (id: string) => {
    expect(await removeCommunityAs(admin, id)).toMatchObject({ ok: true });
    expect(await restoreCommunityAs(admin, id)).toMatchObject({ ok: true });
    expect(await db().select().from(communityRemovals)).toEqual([]);
    return followersOf(id);
  };
  await seedOnHome(tech);
  expect(await again(tech.id)).toEqual([]);
  const site = await seedSiteAccount(people.admin.id);
  expect(await again(tech.id)).toEqual([site.id]);
  expect(await again(news.id)).toEqual([]);
  // Its own moderators banned the site account there.
  await seedBan(tech, site);
  expect(await again(tech.id)).toEqual([]);
  await clearHome();
  expect(await again(tech.id)).toEqual([]);
});

test('the page in its place: anyone is told it was removed, an admin also who, when and why; a post in it answers alike', async () => {
  const { people, tech, techPost, news, admin } = await setup();
  await removeCommunityAs(admin, tech.id, { reason: 'Scams' });
  const adminWithout = person(people.adminWithoutTwoFactor.id, 'admin');
  for (const of of [{ communityId: tech.id }, { postId: techPost.id }]) {
    for (const viewer of [null, person(people.user.id), adminWithout]) expect(await readRemoval(of, viewer)).toEqual({ details: null });
    expect(await readRemoval(of, admin)).toEqual({
      details: {
        community: expect.objectContaining({ id: tech.id, handle: 'tech@lemmy.test' }),
        reason: 'Scams',
        by: 'avery',
        at: expect.any(String),
      },
    });
  }
  expect(await readRemoval({ communityId: news.id }, admin)).toBeNull();
});

test('a peer still takes its content away while the community is removed, and nothing else; people here cannot', async () => {
  const { people, instances, tech, techPost, admin } = await setup();
  const mine = await seedPost(instances.local, tech, people.user);
  const comment = await seedComment(instances.lemmy, techPost, people.remoteUser);
  await removeCommunityAs(admin, tech.id);
  await writer().delete(outbox);
  const peer = {
    ...remote(people.remoteUser.id),
    announcedBy: { communityId: tech.id, announceApId: 'https://lemmy.test/a/1' },
  } as Principal;
  const target = { kind: 'post' as const, id: techPost.id };
  const closed = { ok: false, reason: 'community.removed' };

  expect(await authorize('post.delete', peer, { postId: techPost.id })).toMatchObject({ ok: true });
  expect(await authorize('comment.delete', peer, { commentId: comment.id })).toMatchObject({ ok: true });
  expect(await authorize('mod.remove', peer, { target })).toMatchObject({ ok: true });
  expect(await authorize('post.update', peer, { postId: techPost.id })).toEqual(closed);
  expect(await authorize('comment.update', peer, { commentId: comment.id })).toEqual(closed);
  expect(await authorize('mod.restore', peer, { target })).toEqual(closed);
  expect(await authorize('mod.pin', peer, { postId: techPost.id })).toEqual(closed);
  expect(await authorize('vote.cast', peer, { target })).toEqual(closed);
  expect(await authorize('post.delete', person(people.user.id), { postId: mine.id })).toEqual(closed);
  expect(await authorize('mod.remove', admin, { target })).toEqual(closed);
});
