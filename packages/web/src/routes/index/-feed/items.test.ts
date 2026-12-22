import type { PostView } from '@feddit-core/schema/views';
import { expect, test } from 'vitest';
import { feedItem } from './items.ts';

const person = {
  id: '018f0000-0000-7000-8000-000000000001',
  apId: 'https://lemmy.test/u/a',
  kind: 'Person',
  name: 'a',
  displayName: null,
  local: false,
  handle: 'a@lemmy.test',
} as const;
const post = (extra: Partial<PostView>): PostView => ({
  id: '018f0000-0000-7000-8000-000000000002',
  apId: 'https://lemmy.test/post/1',
  title: 'A post',
  url: null,
  urlContentType: null,
  thumbnailUrl: null,
  contentHtml: null,
  excerpt: null,
  author: person,
  authorIconUrl: null,
  authorBadge: null,
  community: {
    ...person,
    id: '018f0000-0000-7000-8000-000000000003',
    apId: 'https://lemmy.test/c/c',
    kind: 'Group',
    name: 'c',
    handle: 'c@lemmy.test',
  },
  communityIconUrl: null,
  publishedAt: '2026-11-09T12:00:00.000Z',
  editedAt: null,
  sensitive: false,
  nsfl: false,
  locked: false,
  featured: false,
  featuredLocal: false,
  deleted: false,
  removed: false,
  counts: { upvotes: 1, downvotes: 0, comments: 0 },
  myVote: 0,
  ...extra,
});
/** A resolver that signs every address the way the proxy does, so a test can see what was asked for. */
const proxy = (url: string | null) => (url ? `/media/proxy?u=${encodeURIComponent(url)}` : null);

test('an image post sends the resolved source and only the origin of its picture', () => {
  const item = feedItem(post({ url: 'https://images.example.test/a/b.png?token=1', urlContentType: 'image/png' }), proxy);
  expect(item.thumbnailSrc).toBe('/media/proxy?u=https%3A%2F%2Fimages.example.test%2Fa%2Fb.png%3Ftoken%3D1');
  expect(item.post.url).toBe('https://images.example.test');
  expect(item.post.thumbnailUrl).toBeNull();
  expect(JSON.stringify(item.post)).not.toContain('b.png');
});

test('an image post with a smaller copy sends its own picture too, resolved, and never the same one twice', () => {
  const url = 'https://images.example.test/a.png';
  const image = (thumbnailUrl: string | null) => feedItem(post({ url, urlContentType: 'image/png', thumbnailUrl }), proxy);
  expect(image('https://images.example.test/small.webp').pictureSrc).toBe('/media/proxy?u=https%3A%2F%2Fimages.example.test%2Fa.png');
  expect(image(url)).not.toHaveProperty('pictureSrc');
  expect(image(null)).not.toHaveProperty('pictureSrc');
  expect(feedItem(post({ url, thumbnailUrl: 'https://images.example.test/t.jpg' }), proxy)).not.toHaveProperty('pictureSrc');
});

test('a thumbnail is resolved and its own address left out; a link keeps its address', () => {
  const link = feedItem(post({ url: 'https://example.test/article', thumbnailUrl: 'https://images.example.test/t.jpg' }), proxy);
  expect(link.thumbnailSrc).toBe('/media/proxy?u=https%3A%2F%2Fimages.example.test%2Ft.jpg');
  expect(link.post).toMatchObject({ url: 'https://example.test/article', thumbnailUrl: null });
});

test('an image whose address does not resolve, or does not parse, leaves no address either', () => {
  const unresolved = feedItem(post({ url: 'https://images.example.test/a.png', urlContentType: 'image/webp' }), () => null);
  expect(unresolved).toMatchObject({ thumbnailSrc: null, post: { url: 'https://images.example.test' } });
  expect(feedItem(post({ url: '/relative/a.png', urlContentType: 'image/png' }), () => null).post.url).toBeNull();
});

test('a text post and an SVG link pass through', () => {
  expect(feedItem(post({}), proxy)).toMatchObject({ thumbnailSrc: null, post: { url: null } });
  const svg = feedItem(post({ url: 'https://images.example.test/a.svg', urlContentType: 'image/svg+xml' }), proxy);
  expect(svg).toMatchObject({ thumbnailSrc: null, post: { url: 'https://images.example.test/a.svg' } });
});

test("the author's picture is neither resolved nor sent: a row shows nobody who posted", () => {
  const asked: unknown[] = [];
  const image = (url: string | null, content: unknown) => (asked.push(content), proxy(url));
  const item = feedItem(post({ authorIconUrl: 'https://lemmy.test/pictrs/a.png' }), image);
  expect(asked).not.toContainEqual({ kind: 'actor', id: person.id, apId: person.apId });
  expect(JSON.stringify(item)).not.toContain('pictrs/a.png');
});

test('only the avatar is asked for with the avatar mark; the thumbnail never is', () => {
  const asked: [string | null, unknown, unknown][] = [];
  const image = (url: string | null, content: unknown, options?: unknown) => (asked.push([url, content, options]), proxy(url));
  feedItem(post({ thumbnailUrl: 'https://images.example.test/t.jpg', communityIconUrl: 'https://lemmy.test/pictrs/image/c.png' }), image);
  expect(asked).toEqual([
    ['https://images.example.test/t.jpg', { kind: 'post', id: post({}).id, apId: post({}).apId }, undefined],
    [
      'https://lemmy.test/pictrs/image/c.png',
      { kind: 'actor', id: post({}).community.id, apId: post({}).community.apId },
      { avatar: true },
    ],
  ]);
});

test("the community's icon is resolved for the community with the avatar mark, its own address left out, and its initial worked out here", () => {
  const asked: unknown[] = [];
  const image = (url: string | null, content: unknown, options?: unknown) => (asked.push([content, options]), proxy(url));
  const { community } = post({});
  const item = feedItem(
    post({ communityIconUrl: 'https://lemmy.test/pictrs/c.png', community: { ...community, displayName: 'ünion' } }),
    image,
  );
  expect(item.communityAvatarSrc).toBe('/media/proxy?u=https%3A%2F%2Flemmy.test%2Fpictrs%2Fc.png');
  expect(asked).toContainEqual([{ kind: 'actor', id: community.id, apId: community.apId }, { avatar: true }]);
  expect(item.post.communityIconUrl).toBeNull();
  expect(item.communityInitial).toBe('Ü');
  // The initial of the name the row shows: a name that draws nothing gives way to the short one.
  expect(feedItem(post({ community: { ...community, displayName: '\u200B' } }), proxy).communityInitial).toBe('C');
  expect(feedItem(post({}), proxy)).toMatchObject({ communityAvatarSrc: null, communityInitial: 'C' });
});

test('a row shows Pinned where its list pins: by default the community pin, or the pin the list names (Home and Local a site pin)', () => {
  const community = post({ featured: true, featuredLocal: false });
  const site = post({ featured: false, featuredLocal: true });
  expect([feedItem(community, proxy).post.featured, feedItem(site, proxy).post.featured]).toEqual([true, false]);
  expect([community, site].map((view) => feedItem(view, proxy, view.featuredLocal).post.featured)).toEqual([false, true]);
});
