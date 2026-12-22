import { beforeEach, expect, test, vi } from 'vitest';
import { callOperation } from '../testing.ts';
import { adminCaller, expectScopes, localHandlesStub, memberCaller, refusal, refusedUnlessAdmin } from './_admin-testing.ts';
import { operation as addCommunities } from './admin-add-communities.ts';
import { operation as createSiteAccount } from './admin-create-site-account.ts';
import { operation as getAdd } from './admin-get-community-add.ts';
import { operation as getSiteAccount } from './admin-get-site-account.ts';
import { operation as joinHome } from './admin-join-home-community.ts';
import { operation as listCommunities } from './admin-list-communities.ts';
import { operation as putHome } from './admin-put-home-community.ts';
import { operation as removeHome } from './admin-remove-home-community.ts';

const core = vi.hoisted(() => ({
  page: vi.fn(),
  one: vi.fn(),
  add: vi.fn(),
  read: vi.fn(),
  put: vi.fn(),
  off: vi.fn(),
  join: vi.fn(),
  account: vi.fn(),
  make: vi.fn(),
}));
vi.mock('@feddit-core/core/home/read', () => ({ pageAdminCommunities: core.page, readAdminCommunity: core.one }));
vi.mock('@feddit-core/core/home/adds', () => ({ requestAddAs: core.add, readAdd: core.read }));
vi.mock('@feddit-core/core/home/service', () => ({ putOnHomeAs: core.put, takeOffHomeAs: core.off, joinAgainAs: core.join }));
vi.mock('@feddit-core/core/home/account', () => ({ readSiteAccount: core.account, createSiteAccountAs: core.make }));
vi.mock('@feddit-core/core/identity/handles', () => ({ localHandles: localHandlesStub }));

const id = '019a0000-0000-7000-8000-0000000000d1';
const actor = (name: string, local = false) => ({
  id,
  apId: `https://lemmy.test/c/${name}`,
  kind: 'Group',
  name,
  displayName: null,
  local,
  handle: local ? name : `${name}@lemmy.test`,
});
const row = {
  actor: actor('tides'),
  iconUrl: 'https://lemmy.test/icon.png',
  onHome: true,
  members: 2,
  lastPostAt: '2026-12-01T10:00:00.000Z',
  joinedBySite: 'waiting',
  askedAt: '2026-12-02T10:00:00.000Z',
  removed: false,
  removal: null,
};
const wire = {
  id,
  handle: 'tides@lemmy.test',
  title: 'tides',
  local: false,
  onHome: true,
  members: 2,
  lastPostAt: row.lastPostAt,
  joinedBySite: 'waiting',
  askedAt: row.askedAt,
  removed: false,
  removal: null,
};
const site = { ...actor('site', true), kind: 'Person' };
const add = {
  id,
  createdAt: '2026-12-02T10:00:00.000Z',
  finishedAt: null,
  lines: [
    { address: 'tides@lemmy.test', state: 'waiting', reason: null, community: actor('tides') },
    { address: 'bread@down.test', state: 'queued', reason: 'peer.unreachable', community: null },
    { address: 'Mine:', state: 'failed', reason: 'home.address_invalid', community: null },
  ],
};
const counts = { all: 3, home: 2, off: 1, removed: 0, local: 1 };

beforeEach(() => {
  vi.resetAllMocks();
  core.page.mockImplementation(refusedUnlessAdmin({ communities: [row, row], counts }));
  core.one.mockImplementation(refusedUnlessAdmin({ community: row }));
  core.add.mockImplementation(refusedUnlessAdmin({ addId: id }));
  core.read.mockImplementation(refusedUnlessAdmin({ add }));
  core.put.mockImplementation(refusedUnlessAdmin({ changed: true }));
  core.off.mockImplementation(refusedUnlessAdmin({ changed: true }));
  core.join.mockImplementation(refusedUnlessAdmin({}));
  core.account.mockImplementation(refusedUnlessAdmin({ account: null }));
  core.make.mockImplementation(refusedUnlessAdmin({ account: site }));
});

const caller = adminCaller();

test('reads need admin:read, and every change admin:communities, from an admin', async () => {
  const writes = [addCommunities, putHome, removeHome, joinHome, createSiteAccount];
  await expectScopes([listCommunities, getAdd, getSiteAccount], writes, 'admin:communities');
  expect(await callOperation(listCommunities, { caller: memberCaller() })).toMatchObject(refusal('auth.admin_required', 403));
  expect(await callOperation(putHome, { caller: memberCaller(), params: { id } })).toMatchObject(refusal('auth.admin_required', 403));
});

test('the communities, a page at a time, with a count for each show', async () => {
  const first = await callOperation(listCommunities, { caller, query: { limit: '1', show: 'home', q: 'tide' } });
  expect(first).toMatchObject({ status: 200, body: { items: [wire], counts } });
  expect(core.page).toHaveBeenLastCalledWith(expect.anything(), { q: 'tide', show: 'home', after: null, limit: 1 });
  const cursor = (first.body as { nextCursor: string }).nextCursor;
  core.page.mockImplementation(refusedUnlessAdmin({ communities: [row], counts: null }));
  expect(await callOperation(listCommunities, { caller, query: { cursor } })).toMatchObject({ status: 200, body: { counts: null } });
  expect(core.page).toHaveBeenLastCalledWith(expect.anything(), { q: '', show: 'all', after: { members: 2, id }, limit: 25 });
  for (const query of [{ show: 'some' }, { cursor: 'x' }, { q: 'a\u0000' }] as Record<string, string>[])
    expect(await callOperation(listCommunities, { caller, query })).toMatchObject(refusal('form.invalid', 422));
});

test('a removed community says why, who and when', async () => {
  const removal = { reason: 'Scams', by: 'avery', at: '2026-12-03T10:00:00.000Z' };
  core.page.mockImplementation(refusedUnlessAdmin({ communities: [{ ...row, removed: true, removal }], counts }));
  const answer = await callOperation(listCommunities, { caller, query: { show: 'removed' } });
  expect(answer).toMatchObject({ status: 200, body: { items: [{ removed: true, removal: { ...removal, by: 'avery@feddit.test' } }] } });
});

test('adding answers the list as it stands, and it can be read again', async () => {
  const body = {
    id,
    createdAt: add.createdAt,
    finishedAt: null,
    total: 3,
    done: 2,
    lines: [
      { address: 'tides@lemmy.test', state: 'waiting', reason: null, detail: null, community: { id, handle: 'tides@lemmy.test' } },
      { state: 'queued', reason: 'peer.unreachable', detail: expect.stringContaining('did not answer') },
      { state: 'failed', reason: 'home.address_invalid', detail: expect.stringContaining('address') },
    ],
  };
  const addresses = 'tides@lemmy.test\nbread@down.test\nMine:';
  expect(await callOperation(addCommunities, { caller, body: { addresses } })).toMatchObject({ status: 201, body });
  expect(core.add).toHaveBeenCalledWith(expect.objectContaining({ siteRole: 'admin' }), addresses);
  expect(await callOperation(getAdd, { caller, params: { id } })).toMatchObject({ status: 200, body });
  core.read.mockResolvedValue({ ok: true, add: null });
  expect(await callOperation(getAdd, { caller, params: { id } })).toMatchObject(refusal('target.not_found', 404));
  expect(await callOperation(addCommunities, { caller, body: { addresses: ['a@b.test'] } })).toMatchObject(refusal('form.invalid', 422));
  for (const [reason, status] of [
    ['site_account.missing', 409],
    ['home.list_empty', 422],
    ['home.list_too_long', 422],
  ] as const) {
    core.add.mockResolvedValue({ ok: false, reason });
    expect(await callOperation(addCommunities, { caller, body: { addresses: '' } })).toMatchObject(refusal(reason, status));
  }
});

test('on and off Home and asking again answer the community as it is now', async () => {
  expect(await callOperation(putHome, { caller, params: { id } })).toMatchObject({ status: 200, body: wire });
  expect(await callOperation(removeHome, { caller, params: { id } })).toMatchObject({ status: 200, body: wire });
  expect(core.off).toHaveBeenCalledWith(expect.objectContaining({ siteRole: 'admin' }), id);
  expect(await callOperation(joinHome, { caller, params: { id } })).toMatchObject({ status: 200, body: wire });
  expect(core.join).toHaveBeenCalledWith(expect.objectContaining({ siteRole: 'admin' }), id);
  core.join.mockResolvedValue({ ok: false, reason: 'home.not_on_home' });
  expect(await callOperation(joinHome, { caller, params: { id } })).toMatchObject(refusal('home.not_on_home', 409));
  for (const [reason, status] of [
    ['home.always', 409],
    ['community.removed', 404],
    ['instance.blocked', 403],
    ['target.not_found', 404],
  ] as const) {
    core.put.mockResolvedValue({ ok: false, reason });
    expect(await callOperation(putHome, { caller, params: { id } })).toMatchObject(refusal(reason, status));
  }
});

test('the site account: none, then made with a name', async () => {
  expect(await callOperation(getSiteAccount, { caller })).toMatchObject({ status: 200, body: { account: null } });
  expect(await callOperation(createSiteAccount, { caller, body: { name: 'site' } })).toMatchObject({
    status: 201,
    body: { account: { id, handle: 'site@feddit.test', local: true } },
  });
  expect(core.make).toHaveBeenCalledWith(expect.objectContaining({ siteRole: 'admin' }), 'site');
  for (const [reason, status] of [
    ['site_account.exists', 409],
    ['name.taken', 409],
    ['name.invalid', 422],
  ] as const) {
    core.make.mockResolvedValue({ ok: false, reason });
    expect(await callOperation(createSiteAccount, { caller, body: { name: 'x' } })).toMatchObject(refusal(reason, status));
  }
});
