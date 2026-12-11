import type { PeerRow } from '@feddit-core/core/peers/read';
import { beforeEach, expect, test, vi } from 'vitest';
import { callOperation } from '../testing.ts';
import { adminCaller, expectScopes, memberCaller, refusal, refusedUnlessAdmin } from './_admin-testing.ts';
import { operation as actOnPeer } from './admin-act-on-peer.ts';
import { operation as listPeers } from './admin-list-peers.ts';

const core = vi.hoisted(() => ({ list: vi.fn(), read: vi.fn(), update: vi.fn() }));
vi.mock('@feddit-core/core/peers/read', () => ({ pagePeers: core.list, readPeer: core.read }));
vi.mock('@feddit-core/core/peers/service', () => ({ updatePeerAs: core.update }));

const lemmy: PeerRow = {
  instanceId: '019a0000-0000-7000-8000-0000000000c5',
  domain: 'lemmy.test',
  software: 'lemmy',
  people: 2,
  lastHeardAt: '2026-12-01T10:00:00.000Z',
  dormant: false,
  media: 'quarantined',
  inboxPaused: false,
  blocked: true,
  reason: 'Spam wave',
  purgedAt: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  core.list.mockImplementation(refusedUnlessAdmin({ peers: [lemmy, { ...lemmy, domain: 'mbin.test' }], trusted: ['lemmy.test'] }));
  core.read.mockImplementation(refusedUnlessAdmin({ peer: lemmy, trusted: [] }));
  core.update.mockImplementation(refusedUnlessAdmin({ instanceId: lemmy.instanceId, modlogId: '019a0000-0000-7000-8000-0000000000f3' }));
});

test('the list needs admin:read and an action admin:peers', async () => {
  await expectScopes([listPeers], [actOnPeer], 'admin:peers');
});

test('peers list a page at a time by domain, with their controls and whether the modlog trusts them', async () => {
  const first = await callOperation(listPeers, { caller: adminCaller(), query: { limit: '1' } });
  expect(first).toMatchObject({
    status: 200,
    body: { items: [{ id: lemmy.instanceId, domain: 'lemmy.test', blocked: true, trusted: true }] },
  });
  expect(core.list).toHaveBeenLastCalledWith(expect.anything(), { after: null, limit: 1 });
  await callOperation(listPeers, { caller: adminCaller(), query: { cursor: (first.body as { nextCursor: string }).nextCursor } });
  expect(core.list).toHaveBeenLastCalledWith(expect.anything(), { after: 'lemmy.test', limit: 25 });
});

test('a caller who is not an admin now is refused before the operation runs', async () => {
  expect(await callOperation(listPeers, { caller: memberCaller() })).toMatchObject(refusal('auth.admin_required', 403));
  const params = { domain: 'lemmy.test', action: 'block' };
  expect(await callOperation(actOnPeer, { caller: memberCaller(), params, body: {} })).toMatchObject(refusal('auth.admin_required', 403));
});

test("each action is the Peers tab's button, by host, and answers the peer", async () => {
  const blocked = await callOperation(actOnPeer, {
    caller: adminCaller(),
    params: { domain: 'Lemmy.Test', action: 'purge' },
    body: { reason: ' Spam ' },
  });
  expect(blocked).toMatchObject({ status: 200, body: { domain: 'lemmy.test' } });
  expect(core.read).toHaveBeenCalledWith(expect.anything(), lemmy.instanceId);
  expect(core.update).toHaveBeenCalledWith(expect.objectContaining({ siteRole: 'admin' }), 'lemmy.test', { purge: true, reason: 'Spam' });
  expect(
    await callOperation(actOnPeer, { caller: adminCaller(), params: { domain: 'lemmy.test', action: 'mute' }, body: {} }),
  ).toMatchObject(refusal('form.invalid', 422));
});
