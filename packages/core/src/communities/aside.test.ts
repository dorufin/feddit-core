import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { actors } from '../db/tables/actors.ts';
import { follows } from '../db/tables/follows.ts';
import { writer } from '../db/write.ts';
import { readPost, type Viewer } from '../posts/read.ts';
import { truncateAll } from '../testing/db.ts';
import { seedBan, seedCommunityRemoval, seedModerator, seedPost } from '../testing/seed-az.ts';
import { declareAge } from '../testing/seed-b1.ts';
import { seedBlock } from '../testing/seed-e1.ts';
import { seedPerson } from '../testing/seed-f.ts';
import { seedActor, seedInstance } from '../testing/seed.ts';
import { readCommunityAside } from './aside.ts';
import { hideNsfw, showNsfw, type NsfwChoice } from './gate.ts';
import { readCommunityPage } from './page.ts';
import { communityRules } from './tables.ts';

// What a post's page says of its community: the community page's answers for the same viewer, and nothing of a
// community that page or the gate would hold back.

beforeEach(truncateAll);

const as = (person: { id: string }): Viewer => ({ actorId: person.id, siteRole: 'user' });

async function world() {
  const local = await seedInstance('feddit.test');
  const lemmy = await seedInstance('lemmy.test', false);
  const viewer = await seedPerson(local, 'viewer');
  const author = await seedPerson(local, 'author');
  const news = await seedActor(local, 'Group', 'news', { displayName: 'The news', summaryMd: 'The **news**.' });
  const lab = await seedActor(lemmy, 'Group', 'lab', {
    summaryHtml: '<p>The remote lab.</p>',
    fetchedAt: new Date('2026-11-08T10:00:00Z'),
  });
  await seedModerator(news, author, { role: 'owner' });
  await writer().insert(communityRules).values({ communityId: news.id, position: 1, title: 'Be civil', bodyMd: 'No *harassment*.' });
  const post = await seedPost(local, news, author);
  const far = await seedPost(local, lab, author);
  return { local, lemmy, viewer, author, news, lab, post, far };
}

/** The aside of the post `id` as its page reads it; null too when the page itself is a 404. */
async function aside(id: string, viewer: Viewer, nsfw: NsfwChoice = hideNsfw) {
  const page = await readPost(id, viewer, undefined, nsfw);
  return page && readCommunityAside(page, viewer);
}

describe('readCommunityAside', () => {
  test('has the community page’s answers for the same viewer, and no more of it than the aside shows', async () => {
    const w = await world();
    await writer().insert(follows).values({ followerId: w.viewer.id, followeeId: w.news.id, state: 'accepted' });
    await seedPost(w.local, w.news, w.author, { sensitive: true });
    await seedPost(w.local, w.news, w.author, { removedAt: new Date() });
    for (const [viewer, post, community] of [
      [as(w.viewer), w.post, w.news],
      [null, w.post, w.news],
      [null, w.far, w.lab],
    ] as const) {
      const page = (await readCommunityPage({ id: community.id }, viewer))!;
      expect(await aside(post.id, viewer)).toEqual({
        blocked: false,
        actor: page.actor,
        about:
          community === w.news
            ? { kind: 'markdown', source: 'The **news**.' }
            : { kind: 'html', html: '<p>The remote lab.</p>', baseUrl: w.lab.apId },
        iconUrl: page.iconUrl,
        subscribers: page.subscribers,
        postCount: 1,
        createdAt: page.createdAt,
        fetchedAt: page.fetchedAt,
        home: page.home,
        indexable: page.indexable,
        rules: page.rules,
        moderators: page.moderators,
        follow: page.followState,
      });
      expect(page.postCount).toBe(1);
    }
    expect(await aside(w.post.id, as(w.viewer))).toMatchObject({ subscribers: 1, follow: 'accepted', rules: [{ title: 'Be civil' }] });
  });

  test('a community the viewer blocks, or whose instance they block: its name and handle alone', async () => {
    const w = await world();
    await seedBlock(w.viewer, w.news);
    await seedBlock(w.viewer, { instance: w.lemmy });
    expect(await aside(w.post.id, as(w.viewer))).toEqual({
      blocked: true,
      actor: expect.objectContaining({ handle: 'news', displayName: 'The news' }),
    });
    expect(await aside(w.far.id, as(w.viewer))).toEqual({ blocked: true, actor: expect.objectContaining({ handle: 'lab@lemmy.test' }) });
    // Someone else's blocks change nothing for this viewer.
    expect(await aside(w.post.id, as(w.author))).toMatchObject({ blocked: false });
    expect(await aside(w.post.id, null)).toMatchObject({ blocked: false });
  });

  test('behind the NSFW gate: nothing, whether the community or the post alone is flagged, until the viewer may see it', async () => {
    const w = await world();
    const adult = await seedActor(w.local, 'Group', 'adult', { sensitive: true, summaryMd: 'Adult sidebar' });
    const inAdult = await seedPost(w.local, adult, w.author);
    const flagged = await seedPost(w.local, w.news, w.author, { sensitive: true });
    for (const post of [inAdult, flagged]) {
      expect(await aside(post.id, null, showNsfw)).toBeNull();
      expect(await aside(post.id, as(w.viewer), showNsfw)).toBeNull();
    }
    await declareAge(w.viewer);
    for (const post of [inAdult, flagged]) {
      expect(await aside(post.id, as(w.viewer), hideNsfw)).toBeNull();
      expect(await aside(post.id, as(w.viewer), showNsfw)).toMatchObject({ blocked: false });
    }
  });

  test('a viewer banned from the community gets no Join, whatever their subscription', async () => {
    const w = await world();
    await writer().insert(follows).values({ followerId: w.viewer.id, followeeId: w.news.id, state: 'accepted' });
    await seedBan(w.news, w.viewer);
    expect(await aside(w.post.id, as(w.viewer))).toMatchObject({ blocked: false, follow: null });
    await seedBan(w.lab, w.viewer, { expiresAt: new Date(Date.now() - 1000) });
    expect(await aside(w.far.id, as(w.viewer))).toMatchObject({ follow: 'none' });
  });

  test('a removed or deleted community: nothing, on a page read before it went too', async () => {
    const w = await world();
    const pages = [(await readPost(w.post.id, null))!, (await readPost(w.far.id, null))!];
    await writer().update(actors).set({ deletedAt: new Date() }).where(eq(actors.id, w.news.id));
    await seedCommunityRemoval(w.lab);
    expect(await readPost(w.post.id, null)).toBeNull();
    expect(await readPost(w.far.id, null)).toBeNull();
    for (const page of pages) expect(await readCommunityAside(page, null)).toBeNull();
  });

  test('a deleted post, or one removed for this viewer, keeps its community’s details', async () => {
    const w = await world();
    const removed = await seedPost(w.local, w.news, w.author, { removedAt: new Date() });
    const deleted = await seedPost(w.local, w.news, w.author, { deletedAt: new Date() });
    for (const post of [removed, deleted])
      expect(await aside(post.id, as(w.viewer))).toMatchObject({ blocked: false, actor: { handle: 'news' }, follow: 'none' });
  });
});
