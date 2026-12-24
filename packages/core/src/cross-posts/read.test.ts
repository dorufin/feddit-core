import type { Uuid } from '@feddit-core/schema/ids';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { hideNsfw } from '../communities/gate.ts';
import { db } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { posts } from '../db/tables/content.ts';
import { writer } from '../db/write.ts';
import { readFeed } from '../feeds/read.ts';
import { linkKey } from '../links/key.ts';
import { peerControls } from '../peers/tables.ts';
import { postViews, readPost, type Viewer } from '../posts/read.ts';
import { truncateAll } from '../testing/db.ts';
import { seedCommunityRemoval, seedPost } from '../testing/seed-az.ts';
import { declareAge, seedPostWorld } from '../testing/seed-b1.ts';
import { seedBlock } from '../testing/seed-e1.ts';
import { seedActor } from '../testing/seed.ts';
import { newestOfLink } from './find.ts';
import { readCrossPosts, readDiscussions } from './read.ts';

beforeEach(truncateAll);

const link = 'https://example.com/story';
const user = (person: { id: string }): Viewer => ({ actorId: person.id as Uuid, siteRole: 'user' });
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);

/** A post of the link in `open`, and what puts another of it into a community of its own. */
async function setup() {
  const world = await seedPostWorld();
  const { local, lemmy } = world.instances;
  const { reader, author } = world.people;
  const post = (community: { id: string }, extra: Partial<typeof posts.$inferInsert> = {}, by: { id: string } = author, on = local) =>
    seedPost(on, community, by, { url: link, linkKey: linkKey(link, 'https://feddit.test'), ...extra });
  const group = (name: string, extra: Partial<typeof actors.$inferInsert> = {}, on = local) => seedActor(on, 'Group', name, extra);
  const source = await post(world.communities.open, { publishedAt: minutesAgo(60) });
  return { ...world, local, lemmy, reader, author, post, group, source };
}

/** The other discussions by community, and that the list and the count agree, on a page of posts and on the post's own. */
async function seen(source: { id: string }, viewer: Viewer): Promise<string[]> {
  const found = await readCrossPosts(source.id, viewer);
  const names = found!.others.map(({ community }) => community.name);
  const row = await db().select().from(posts).where(eq(posts.id, source.id));
  expect((await postViews(row, viewer))[0]?.crossPosts ?? 0).toBe(names.length);
  expect(found!.post.crossPosts ?? 0).toBe(names.length);
  return names;
}

test('the other communities that discuss the link: most comments first, one entry each, the post itself never', async () => {
  const { post, group, source, reader, communities } = await setup();
  const [quiet, busy, twice] = [await group('quiet'), await group('busy'), await group('twice')];
  await post(quiet, { commentCount: 1 });
  await post(busy, { commentCount: 40, upvotes: 7 });
  await post(twice, { commentCount: 2, title: 'fewer', publishedAt: minutesAgo(1) });
  await post(twice, { commentCount: 9, title: 'more', publishedAt: minutesAgo(9) });
  // Another post of it in the same community is not another community.
  await post(communities.open);
  await post(await group('elsewhere'), {
    url: 'https://example.com/other',
    linkKey: linkKey('https://example.com/other', 'https://feddit.test'),
  });

  expect(await seen(source, user(reader))).toEqual(['busy', 'twice', 'quiet']);
  expect(await seen(source, null)).toEqual(['busy', 'twice', 'quiet']);
  const { others } = (await readCrossPosts(source.id, null))!;
  expect(others[0]).toMatchObject({ counts: { comments: 40, upvotes: 7 }, author: { name: 'author' } });
  expect(others[1]!.title).toBe('more');
});

test('a post nobody else has, and one without a link, say nothing', async () => {
  const { source, posts: made } = await setup();
  expect(await seen(source, null)).toEqual([]);
  expect((await readPost(source.id, null, db(), hideNsfw, hideNsfw))?.view).not.toHaveProperty('crossPosts');
  expect(await seen({ id: made.local.normal }, null)).toEqual([]);
});

describe('neither the count nor the list tells of a post the reader may not see', () => {
  /** What the other post, or the reader, is in each case. */
  const cases: [string, (w: Awaited<ReturnType<typeof setup>>) => Promise<unknown>][] = [
    ['removed', async ({ post, group }) => post(await group('other'), { removedAt: new Date() })],
    ['deleted', async ({ post, group }) => post(await group('other'), { deletedAt: new Date() })],
    ['dated in the future', async ({ post, group }) => post(await group('other'), { publishedAt: new Date(Date.now() + 3_600_000) })],
    ['in a deleted community', async ({ post, group }) => post(await group('other', { deletedAt: new Date() }))],
    [
      'in a community removed from this site',
      async ({ post, group }) => {
        const other = await group('other');
        await seedCommunityRemoval(other);
        await post(other);
      },
    ],
    [
      'by someone the reader blocks',
      async ({ post, group, people, reader }) => {
        await seedBlock(reader, people.owner);
        await post(await group('other'), {}, people.owner);
      },
    ],
    [
      'in a community the reader blocks',
      async ({ post, group, reader }) => {
        const other = await group('other');
        await seedBlock(reader, other);
        await post(other);
      },
    ],
    [
      'on an instance the reader blocks',
      async ({ post, group, lemmy, people, reader }) => {
        await seedBlock(reader, { instance: lemmy });
        await post(await group('other', {}, lemmy), {}, people.remoteAuthor, lemmy);
      },
    ],
    [
      'on an instance this site blocks',
      async ({ post, group, lemmy, people }) => {
        await writer().insert(peerControls).values({ instanceId: lemmy.id, blocked: true });
        await post(await group('other', {}, lemmy), {}, people.remoteAuthor, lemmy);
      },
    ],
    ['flagged NSFW, without a 16+ declaration', async ({ post, group }) => post(await group('other'), { sensitive: true })],
    ['in an NSFL community, without a 16+ declaration', async ({ post, group }) => post(await group('other', { nsfl: true }))],
  ];
  test.each(cases)('%s', async (_, make) => {
    const world = await setup();
    await make(world);
    expect(await seen(world.source, user(world.reader))).toEqual([]);
    // Nor in what a feed's row carries, nor to someone about to post the link.
    const feed = await readFeed({ feed: 'all', sort: 'new' }, user(world.reader));
    expect(feed.items.find(({ id }) => id === world.source.id)).not.toHaveProperty('crossPosts');
    expect((await readDiscussions(link, user(world.reader))).map(({ community }) => community.name)).toEqual(['open']);
  });
});

test('a flagged one is there for a reader who declared 16+, and not under a narrower choice', async () => {
  const { post, group, source, reader } = await setup();
  await declareAge(reader);
  await post(await group('other'), { sensitive: true });
  expect(await seen(source, user(reader))).toEqual(['other']);
  expect(await readCrossPosts(source.id, user(reader), { nsfw: hideNsfw })).toMatchObject({ others: [] });
  const feed = await readFeed({ feed: 'all', sort: 'new', nsfw: hideNsfw }, user(reader));
  expect(feed.items.find(({ id }) => id === source.id)).not.toHaveProperty('crossPosts');
});

test('a post the reader cannot read is no way to its link', async () => {
  const { post, group, reader, people, communities, posts: made } = await setup();
  await post(await group('other'));
  const removed = await post(communities.open, { removedAt: new Date() });
  const deleted = await post(communities.open, { deletedAt: new Date() });
  const gated = await post(communities.open, { sensitive: true });
  const closed = await post(communities.removed);
  for (const { id } of [removed, deleted, gated, closed, { id: 'nonsense' }, { id: '00000000-0000-7000-8000-000000000000' }])
    expect(await readCrossPosts(id, user(reader))).toBeNull();
  const [tombstone] = await postViews(await db().select().from(posts).where(eq(posts.id, removed.id)), user(reader));
  expect(tombstone).toMatchObject({ removed: true, url: null });
  expect(tombstone).not.toHaveProperty('crossPosts');
  // Whoever moderates the community reads the removed post, unless they ask as a member.
  expect((await readCrossPosts(removed.id, user(people.moderator)))?.others).toHaveLength(1);
  expect(await readCrossPosts(removed.id, { actorId: people.moderator.id as Uuid, siteRole: 'user', asMember: true })).toBeNull();
  expect(await readCrossPosts(made.local.normal, user(reader))).toMatchObject({ others: [] });
});

test(`only the newest ${newestOfLink} posts of a link are looked at`, async () => {
  const { post, group, source } = await setup();
  await post(await group('oldest'), { publishedAt: minutesAgo(500), commentCount: 900 });
  // The source and these are the newest: the oldest is one too many.
  for (let i = 0; i < newestOfLink - 1; i += 1) await post(await group(`c${i}`), { publishedAt: minutesAgo(i) });
  const names = await seen(source, null);
  expect(names).toHaveLength(newestOfLink - 1);
  expect(names).not.toContain('oldest');
});

test('where an address is discussed, whichever way it is written; nothing for what is no link', async () => {
  const { post, group } = await setup();
  await post(await group('other'), { commentCount: 3 });
  const found = await readDiscussions('http://www.example.com/story/?utm_source=x#top', null);
  expect(found.map(({ community }) => community.name)).toEqual(['other', 'open']);
  expect(await readDiscussions('not a link', null)).toEqual([]);
  expect(await readDiscussions('https://feddit.test/media/0190', null)).toEqual([]);
});
