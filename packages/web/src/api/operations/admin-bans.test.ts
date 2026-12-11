import type { SiteBanRow } from '@feddit-core/core/bans/read';
import type { ActorRef } from '@feddit-core/schema/views';
import { beforeEach, expect, test, vi } from 'vitest';
import { callOperation } from '../testing.ts';
import { adminCaller, expectScopes, localHandlesStub, memberCaller, refusal, refusedUnlessAdmin } from './_admin-testing.ts';
import { operation as createBan } from './admin-create-ban.ts';
import { operation as deleteBan } from './admin-delete-ban.ts';
import { operation as getCandidate } from './admin-get-ban-candidate.ts';
import { operation as listBans } from './admin-list-bans.ts';

const core = vi.hoisted(() => ({ list: vi.fn(), candidate: vi.fn(), ban: vi.fn(), unban: vi.fn() }));
vi.mock('@feddit-core/core/bans/read', () => ({ listSiteBans: core.list, siteBanCandidate: core.candidate }));
vi.mock('@feddit-core/core/bans/service', () => ({ siteBanAs: core.ban, siteUnbanAs: core.unban }));
vi.mock('@feddit-core/core/identity/handles', () => ({ localHandles: localHandlesStub }));

const wasp: ActorRef = {
  id: '019a0000-0000-7000-8000-0000000000b3',
  apId: 'https://lemmy.test/u/wasp',
  kind: 'Person',
  name: 'wasp',
  displayName: 'Wasp',
  local: false,
  handle: 'wasp@lemmy.test',
};
const avery: ActorRef = {
  ...wasp,
  id: '019a0000-0000-7000-8000-0000000000b4',
  name: 'avery',
  displayName: null,
  local: true,
  handle: 'avery',
};
const ban: SiteBanRow = {
  person: wasp,
  home: 'lemmy.test',
  reason: 'Spam',
  bannedBy: avery,
  source: 'local',
  removeContent: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  expiresAt: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  core.list.mockImplementation(refusedUnlessAdmin({ bans: [ban] }));
  core.candidate.mockImplementation(refusedUnlessAdmin({ candidate: { person: wasp, counts: { posts: 2, comments: 5 }, banned: true } }));
  core.ban.mockImplementation(refusedUnlessAdmin({ modlogId: '019a0000-0000-7000-8000-0000000000f1' }));
  core.unban.mockImplementation(refusedUnlessAdmin({ modlogId: '019a0000-0000-7000-8000-0000000000f2' }));
});

test('the list and the candidate need admin:read, ban and unban admin:bans', async () => {
  await expectScopes([listBans, getCandidate], [createBan, deleteBan], 'admin:bans');
});

test('bans list with people as refs', async () => {
  expect(await callOperation(listBans, { caller: adminCaller() })).toMatchObject({
    status: 200,
    body: {
      items: [
        {
          person: { handle: 'wasp@lemmy.test', displayName: 'Wasp', local: false },
          bannedBy: { handle: 'avery@feddit.test', local: true },
          removeContent: true,
          expiresAt: null,
        },
      ],
    },
  });
});

test('a caller who is not an admin now is refused before the operation runs', async () => {
  expect(await callOperation(listBans, { caller: memberCaller() })).toMatchObject(refusal('auth.admin_required', 403));
  const body = { person: wasp.id, reason: 'Spam' };
  expect(await callOperation(createBan, { caller: memberCaller(), body })).toMatchObject(refusal('auth.admin_required', 403));
});

test('the candidate carries the counts; a handle nobody holds is a 404', async () => {
  const found = await callOperation(getCandidate, { caller: adminCaller(), query: { handle: 'wasp@lemmy.test' } });
  expect(found).toMatchObject({ status: 200, body: { person: { id: wasp.id }, counts: { posts: 2, comments: 5 }, banned: true } });
  core.candidate.mockResolvedValue({ ok: true, candidate: null });
  expect(await callOperation(getCandidate, { caller: adminCaller(), query: { handle: 'nobody' } })).toMatchObject(
    refusal('target.not_found', 404),
  );
});

test('a ban needs a reason and a future expiry, and answers 201 with the ban', async () => {
  const until = new Date(Date.now() + 86_400_000).toISOString();
  const made = await callOperation(createBan, { caller: adminCaller(), body: { person: wasp.id, reason: ' Spam ', expiresAt: until } });
  expect(made).toMatchObject({ status: 201, body: { person: { id: wasp.id }, reason: 'Spam' } });
  expect(core.ban).toHaveBeenCalledWith(expect.objectContaining({ siteRole: 'admin' }), wasp.id, {
    reason: 'Spam',
    public: false,
    expiresAt: until,
    removeContent: false,
  });
  core.ban.mockClear();
  const past = '2020-01-01T00:00:00.000Z';
  const noDate = '2030-13-41T00:00:00.000Z';
  for (const body of [
    { person: wasp.id },
    { person: wasp.id, reason: '  ' },
    { person: wasp.id, reason: 'Spam', expiresAt: past },
    { person: wasp.id, reason: 'Spam', expiresAt: noDate },
  ]) {
    expect(await callOperation(createBan, { caller: adminCaller(), body })).toMatchObject(refusal('form.invalid', 422));
  }
  expect(core.ban).not.toHaveBeenCalled();
});

test('an unban answers 204 and passes the optional reason', async () => {
  const lifted = await callOperation(deleteBan, {
    caller: adminCaller(),
    params: { person: wasp.id },
    query: { reason: 'Appeal', public: 'true' },
  });
  expect(lifted.status).toBe(204);
  expect(core.unban).toHaveBeenCalledWith(expect.anything(), wasp.id, { reason: 'Appeal', public: true });
});
