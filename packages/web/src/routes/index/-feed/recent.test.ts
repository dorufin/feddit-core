import type { PostView } from '@feddit-core/schema/views';
import { expect, test, vi } from 'vitest';

// The Recent posts read's own part (recent.ts): what input it takes, and what of each post it sends. Which posts
// a viewer gets back is core's readPostsById (feeds/read.test.ts).

// The validator and handler as the module gives them to createServerFn.
const fn = vi.hoisted(() => ({
  validate: (_data: unknown): unknown => undefined,
  handler: async (_context: { data: { ids: string[] } }): Promise<{ posts: Record<string, unknown>[] }> => ({ posts: [] }),
}));
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    validator: (validate: typeof fn.validate) => {
      fn.validate = validate;
      return { handler: (handler: typeof fn.handler) => (fn.handler = handler) };
    },
  }),
}));
vi.mock('../../../server/auth.ts', () => ({ pageSession: async () => null }));
vi.mock('../../../server/markdown.ts', () => ({
  createMarkdownRenderer: async () => ({ image: (url: string | null) => url && `/media/proxy?u=${url}` }),
}));
const asked = vi.hoisted(() => ({ ids: [] as readonly string[], views: [] as PostView[] }));
vi.mock('@feddit-core/core/feeds/read', () => ({
  readPostsById: async (ids: readonly string[]) => {
    asked.ids = ids;
    return asked.views;
  },
}));
await import('./recent.ts');
const { validate, handler } = fn;

const id = (n: number) => `018f0000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const actor = { apId: 'https://feddit.test/a', name: 'news', displayName: null, local: true, handle: 'news' } as const;
const view = (n: number, extra: Partial<PostView> = {}): PostView => ({
  id: id(n),
  apId: `https://feddit.test/post/${n}`,
  title: `Post ${n}`,
  url: null,
  urlContentType: null,
  thumbnailUrl: `https://pictures.example/${n}.png`,
  contentHtml: null,
  excerpt: 'never sent',
  author: { ...actor, id: id(900), kind: 'Person' },
  authorIconUrl: null,
  authorBadge: null,
  community: { ...actor, id: id(901), kind: 'Group' },
  communityIconUrl: null,
  publishedAt: '2026-11-09T12:00:00.000Z',
  editedAt: null,
  sensitive: false,
  nsfl: false,
  locked: false,
  featured: false,
  deleted: false,
  removed: false,
  counts: { upvotes: 12, downvotes: 2, comments: 3 },
  myVote: 0,
  ...extra,
});

test('up to ten post ids and nothing else; a refusal names no value', () => {
  const ten = Array.from({ length: 10 }, (_, n) => id(n));
  expect(validate({ ids: ten })).toEqual({ ids: ten });
  expect(validate({ ids: [] })).toEqual({ ids: [] });
  for (const data of [{ ids: [...ten, id(10)] }, { ids: ['not-a-post'] }, { ids: [42] }, { ids: ten, viewer: 'x' }, {}, null]) {
    let message = '';
    try {
      validate(data);
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }
    expect(message, JSON.stringify(data)).toMatch(/^input refused/);
    expect(message).not.toContain('not-a-post');
  }
});

test('each post as the tile draws it, in the order read; a sensitive post sends that it has a picture, not the picture', async () => {
  asked.views = [view(2), view(1, { sensitive: true }), view(3, { thumbnailUrl: null })];
  const { posts } = await handler({ data: { ids: [id(2), id(1), id(3)] } });
  expect(asked.ids).toEqual([id(2), id(1), id(3)]);
  expect(posts).toEqual([
    expect.objectContaining({
      id: id(2),
      score: 10,
      comments: 3,
      thumbnailSrc: '/media/proxy?u=https://pictures.example/2.png',
      covered: false,
    }),
    expect.objectContaining({ id: id(1), nsfw: true, thumbnailSrc: null, covered: true }),
    expect.objectContaining({ id: id(3), thumbnailSrc: null, covered: false }),
  ]);
  expect(Object.keys(posts[0]!).sort()).toEqual(
    [
      'comments',
      'community',
      'communityAvatarSrc',
      'communityInitial',
      'covered',
      'id',
      'nsfl',
      'nsfw',
      'publishedAt',
      'score',
      'thumbnailSrc',
      'title',
    ].sort(),
  );
});
