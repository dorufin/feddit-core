import { beforeEach, describe, expect, test } from 'vitest';
import { hideNsfw } from '../communities/gate.ts';
import { readActivity } from '../profiles/read.ts';
import { truncateAll } from '../testing/db.ts';
import { seedCommunityRemoval } from '../testing/seed-az.ts';
import { seedFeedPost, seedFeedWorld, seedFollow } from '../testing/seed-c1.ts';
import { resetHomeShows, seedHomeShows, seedOnHome } from '../testing/seed-home.ts';
import { seedActor } from '../testing/seed.ts';
import { sorts, type Sort } from './input.ts';
import { feedHasPosts, readFeed, readPostsById, type FeedRequest } from './read.ts';
import { readSyndication } from './syndication.ts';

// Home in both settings of `home.shows`: everything this site receives, or this site's own communities
// and the remote ones admins put on Home. Everything that is not Home lists what it always did.

beforeEach(truncateAll);

const day = 24 * 3_600_000;
const minute = 60_000;

/** Two posts in each of a local community, a chosen remote one and one that is not chosen, a day and ten days old. */
async function world() {
  const { instances, people, communities } = await seedFeedWorld();
  const other = await seedActor(instances.lemmy, 'Group', 'other');
  const make = (community: { id: string }, name: string, ago: number, up: number, extra = {}) =>
    seedFeedPost(community === communities.news ? instances.local : instances.lemmy, community, people.author, {
      title: `${name} ${Math.round(ago / day)}`,
      ago,
      up,
      ...extra,
    });
  const posts = [];
  for (const [index, [community, name]] of (
    [
      [communities.news, 'local'],
      [communities.remoteTech, 'chosen'],
      [other, 'other'],
    ] as const
  ).entries())
    posts.push(
      await make(community, name, day + index * minute, 3 - index),
      await make(community, name, 10 * day + index * minute, 9 - index),
    );
  await seedOnHome(communities.remoteTech);
  return { instances, people, communities, other, posts, make };
}
type World = Awaited<ReturnType<typeof world>>;

const viewerOf = (person: { id: string }) => ({ actorId: person.id, siteRole: 'user' as const });
const names = (items: { title: string }[]) => items.map(({ title }) => title.split(' ')[0]);

/** Home's titles, a page of `limit` at a time to its end. */
async function walk(sort: Sort, viewer: ReturnType<typeof viewerOf> | null, limit: number, extra: Partial<FeedRequest> = {}) {
  const titles: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await readFeed({ feed: 'all', sort, period: 'all', limit, cursor, ...extra }, viewer);
    titles.push(...page.items.map(({ title }) => title));
    cursor = page.next ?? undefined;
  } while (cursor);
  return titles;
}

describe('Home', () => {
  const orders: Record<Sort, (w: string[]) => string[]> = {
    new: (names) => [...names.map((name) => `${name} 1`), ...names.map((name) => `${name} 10`)],
    hot: (names) => [...names.map((name) => `${name} 1`), ...names.map((name) => `${name} 10`)],
    old: (names) => [...names.toReversed().map((name) => `${name} 10`), ...names.toReversed().map((name) => `${name} 1`)],
    top: (names) => [...names.map((name) => `${name} 10`), ...names.map((name) => `${name} 1`)],
  };

  test.each(sorts)(
    '%s: everything by default, else this site’s and the chosen ones, for a visitor and a member, across pages',
    async (sort) => {
      const w = await world();
      for (const viewer of [null, viewerOf(w.people.stranger)]) {
        await resetHomeShows();
        expect(await walk(sort, viewer, 2)).toEqual(orders[sort](['local', 'chosen', 'other']));
        await seedHomeShows('chosen');
        expect(await walk(sort, viewer, 3)).toEqual(orders[sort](['local', 'chosen']));
        await seedHomeShows('everything');
        expect(await walk(sort, viewer, 20)).toEqual(orders[sort](['local', 'chosen', 'other']));
      }
    },
  );

  test('a period of Top, and the pins, keep to the chosen ones', async () => {
    const w = await world();
    await w.make(w.other, 'pinned-other', 2 * day, 0, { featuredLocal: true });
    await w.make(w.communities.remoteTech, 'pinned-chosen', 2 * day + minute, 0, { featuredLocal: true });
    const top = async () => names((await readFeed({ feed: 'all', sort: 'top', period: 'week', pinned: true }, null)).items);
    expect(await top()).toEqual(['pinned-other', 'pinned-chosen', 'local', 'chosen', 'other']);
    await seedHomeShows('chosen');
    expect(await top()).toEqual(['pinned-chosen', 'local', 'chosen']);
    expect(await walk('new', null, 2, { pinned: true })).toEqual(['pinned-chosen 2', 'local 1', 'chosen 1', 'local 10', 'chosen 10']);
  });

  test('a chosen community that was removed is out, and with nothing to show Home is empty', async () => {
    const w = await world();
    await seedHomeShows('chosen');
    expect(await feedHasPosts('all', null)).toBe(true);
    await seedCommunityRemoval(w.communities.remoteTech);
    expect(new Set(names((await readFeed({ feed: 'all', sort: 'new' }, null)).items))).toEqual(new Set(['local']));
    await truncateAll();
    await seedHomeShows('chosen');
    expect(await readFeed({ feed: 'all', sort: 'hot' }, null)).toEqual({ items: [], next: null });
    expect(await feedHasPosts('all', null)).toBe(false);
  });

  test('its Atom feed follows the setting', async () => {
    await world();
    const listed = async () => new Set(names((await readSyndication({ kind: 'home' }))!.posts.map(({ view }) => view)));
    expect(await listed()).toEqual(new Set(['local', 'chosen', 'other']));
    await seedHomeShows('chosen');
    expect(await listed()).toEqual(new Set(['local', 'chosen']));
  });
});

test('every list that is not Home shows the same in both settings', async () => {
  const w = await world();
  await seedFollow(w.people.viewer, w.other);
  const viewer = viewerOf(w.people.viewer);
  const read = async ({ other, people, posts }: World) => ({
    subscribed: names((await readFeed({ feed: 'subscribed', sort: 'new' }, viewer)).items),
    local: names((await readFeed({ feed: 'local', sort: 'new' }, viewer)).items),
    moderating: names((await readFeed({ feed: 'moderating', sort: 'new' }, viewer)).items),
    community: names((await readFeed({ feed: 'all', sort: 'new', scope: { communityId: other.id } }, null)).items),
    communityAtom: names((await readSyndication({ kind: 'community', handle: 'other@lemmy.test' }))!.posts.map(({ view }) => view)),
    personAtom: (await readSyndication({ kind: 'person', handle: people.author.name }))!.posts.length,
    profile: (await readActivity({ personId: people.author.id, tab: 'posts', sort: 'new' }, null)).items.length,
    recent: names(
      await readPostsById(
        posts.map(({ id }) => id),
        null,
      ),
    ),
  });
  const before = await read(w);
  expect(before.community).toEqual(['other', 'other']);
  expect(before.subscribed).toContain('other');
  expect(before.recent).toContain('other');
  await seedHomeShows('chosen');
  expect(await read(w)).toEqual(before);
});

test('the API’s NSFW choice narrows the chosen ones as it does everything', async () => {
  const w = await world();
  await w.make(w.communities.remoteTech, 'flagged', day, 0, { sensitive: true });
  await seedHomeShows('chosen');
  const all = await walk('new', viewerOf(w.people.viewer), 20);
  expect(all.map((title) => title.split(' ')[0])).toContain('flagged');
  expect(await walk('new', viewerOf(w.people.viewer), 20, { nsfw: hideNsfw })).not.toContain('flagged 1');
});
