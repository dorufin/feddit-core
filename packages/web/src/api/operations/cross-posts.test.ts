import { expect, test, vi } from 'vitest';
import { callOperation, tokenCaller } from '../testing.ts';

// GET /posts/{id}/cross-posts with core's readCrossPosts stubbed (core cross-posts/read.test.ts has the rules it applies).

const core = vi.hoisted(() => ({ readCrossPosts: vi.fn() }));
vi.mock('@feddit-core/core/cross-posts/read', () => core);
vi.mock('@feddit-core/core/identity/handles', async () => (await import('./_read-testing.ts')).handles);
vi.mock('../../server/markdown.ts', async () => (await import('./_read-testing.ts')).markdown);

const { operation } = await import('./list-cross-posts.ts');
const { commentId, mira, postId, postView } = await import('./_read-testing.ts');

const call = (query: Record<string, string> = {}) =>
  callOperation(operation, { caller: tokenCaller(['read']), params: { id: postId }, query });

test('the other discussions, in pages, read as a member and under the account’s own NSFW choice', async () => {
  const others = [postView({ id: commentId, crossPosts: 2 }), postView({ crossPosts: 2 })];
  core.readCrossPosts.mockResolvedValue({ post: postView(), others });
  const first = await call({ limit: '1' });
  expect(first.body).toMatchObject({ items: [{ id: commentId, crossPostCount: 2 }], nextCursor: expect.any(String) });
  const second = await call({ limit: '1', cursor: (first.body as { nextCursor: string }).nextCursor, nsfw: 'true' });
  expect(second.body).toMatchObject({ items: [{ id: postId }], nextCursor: null });
  const viewer = { actorId: mira.id, siteRole: 'user', asMember: true };
  expect(core.readCrossPosts).toHaveBeenNthCalledWith(1, postId, viewer, { nsfw: { always: false, once: [] } });
  expect(core.readCrossPosts).toHaveBeenNthCalledWith(2, postId, viewer, { nsfw: { always: true, once: [] } });
});

test('a post the account cannot read is not found', async () => {
  core.readCrossPosts.mockResolvedValue(null);
  expect((await call()).status).toBe(404);
});
