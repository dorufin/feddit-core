import { beforeEach, expect, test, vi } from 'vitest';
import { callOperation, tokenCaller } from '../testing.ts';

// Following communities, and the communities the account moderates, with core stubbed.

const core = vi.hoisted(() => ({
  followsPage: vi.fn(),
  moderatingPage: vi.fn(),
  joinCommunityAs: vi.fn(),
  leaveCommunityAs: vi.fn(),
  readCommunity: vi.fn(),
}));
vi.mock('@feddit-core/core/follows/read', () => ({ followsPage: core.followsPage }));
vi.mock('@feddit-core/core/profiles/own', () => ({ moderatingPage: core.moderatingPage }));
vi.mock('@feddit-core/core/directory/follow', () => ({ joinCommunityAs: core.joinCommunityAs, leaveCommunityAs: core.leaveCommunityAs }));
vi.mock('@feddit-core/core/communities/read', () => ({ readCommunity: core.readCommunity }));
vi.mock('@feddit-core/core/identity/handles', async () => (await import('./_read-testing.ts')).handles);

const list = (await import('./account-list-follows.ts')).operation;
const moderates = (await import('./account-list-moderates.ts')).operation;
const follow = (await import('./account-follow-community.ts')).operation;
const unfollow = (await import('./account-unfollow-community.ts')).operation;
const { tea } = await import('./_read-testing.ts');
const reader = tokenCaller(['account:read']);
const writer = tokenCaller(['account:write']);
const at = '2026-12-01 10:00:00.123456+00';

beforeEach(() => {
  for (const fn of Object.values(core)) fn.mockReset();
});

test('the scopes: lists take account:read, following and leaving account:write', () => {
  expect([list.scope, moderates.scope, follow.scope, unfollow.scope]).toEqual([
    'account:read',
    'account:read',
    'account:write',
    'account:write',
  ]);
});

test("the follows list pages by core's position; a cursor that is not one is a 422 before core is asked", async () => {
  const row = { community: tea, state: 'pending', followedAt: '2026-12-01T10:00:00.123Z', position: { at, id: tea.id } };
  core.followsPage.mockResolvedValue([row, { ...row, community: { ...tea, id: '019a0000-0000-7000-8000-0000000000d2' } }]);
  const { status, body } = await callOperation(list, { caller: reader, query: { limit: '1' } });
  expect(status).toBe(200);
  const page = body as { items: unknown[]; nextCursor: string };
  expect(page.items).toEqual([
    { community: { id: tea.id, handle: 'tea@feddit.test', title: 'Tea', local: true }, state: 'pending', followedAt: row.followedAt },
  ]);
  expect(core.followsPage).toHaveBeenLastCalledWith(reader.principal.actorId, { after: null, limit: 1 });
  await callOperation(list, { caller: reader, query: { cursor: page.nextCursor } });
  expect(core.followsPage).toHaveBeenLastCalledWith(reader.principal.actorId, { after: { at, id: tea.id }, limit: 25 });
  const calls = core.followsPage.mock.calls.length;
  expect((await callOperation(list, { caller: reader, query: { cursor: 'nonsense' } })).status).toBe(422);
  expect(core.followsPage.mock.calls.length).toBe(calls);
});

test('the moderated communities carry the role', async () => {
  core.moderatingPage.mockResolvedValue({
    ok: true,
    rows: [{ community: tea, role: 'owner', since: '2026-01-01T00:00:00.000Z', position: { at, id: tea.id } }],
  });
  const { body } = await callOperation(moderates, { caller: reader });
  expect(body).toEqual({
    items: [{ community: expect.objectContaining({ id: tea.id }), role: 'owner', since: '2026-01-01T00:00:00.000Z' }],
    nextCursor: null,
  });
  expect(core.moderatingPage).toHaveBeenCalledWith(reader.principal, { after: null, limit: 25 });
});

test("joining answers the follow's state; a ban from the community is core's refusal, passed on", async () => {
  core.joinCommunityAs.mockResolvedValue({ ok: true, state: 'accepted' });
  expect(await callOperation(follow, { caller: writer, params: { id: tea.id } })).toMatchObject({
    status: 200,
    body: { state: 'accepted' },
  });
  expect(core.joinCommunityAs).toHaveBeenCalledWith(writer.principal, tea.id);
  core.joinCommunityAs.mockResolvedValue({ ok: false, reason: 'community.banned' });
  expect(await callOperation(follow, { caller: writer, params: { id: tea.id } })).toMatchObject({
    status: 403,
    body: { code: 'community.banned' },
  });
  expect((await callOperation(follow, { caller: writer, params: { id: 'tea' } })).status).toBe(422);
});

test('leaving a community not joined is done; leaving one that is not there is not found', async () => {
  core.leaveCommunityAs.mockResolvedValue({ ok: false, reason: 'target.not_found' });
  core.readCommunity.mockResolvedValueOnce({ actor: tea });
  expect((await callOperation(unfollow, { caller: writer, params: { id: tea.id } })).status).toBe(204);
  core.readCommunity.mockResolvedValueOnce(null);
  expect((await callOperation(unfollow, { caller: writer, params: { id: tea.id } })).status).toBe(404);
  core.leaveCommunityAs.mockResolvedValue({ ok: false, reason: 'auth.site_banned' });
  expect((await callOperation(unfollow, { caller: writer, params: { id: tea.id } })).status).toBe(403);
});
