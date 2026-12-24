import type { CustomPageRow } from '@feddit-core/core/custom-pages/read';
import { beforeEach, expect, test, vi } from 'vitest';
import { callOperation } from '../testing.ts';
import { adminCaller, expectScopes, localHandlesStub, memberCaller, refusal, refusedUnlessAdmin } from './_admin-testing.ts';
import { operation as createPage } from './admin-create-custom-page.ts';
import { operation as deletePage } from './admin-delete-custom-page.ts';
import { operation as getPage } from './admin-get-custom-page.ts';
import { operation as listPages } from './admin-list-custom-pages.ts';
import { operation as publishPage } from './admin-publish-custom-page.ts';
import { operation as savePage } from './admin-save-custom-page.ts';
import { operation as unpublishPage } from './admin-unpublish-custom-page.ts';

const core = vi.hoisted(() => ({ list: vi.fn(), read: vi.fn(), save: vi.fn(), publish: vi.fn(), unpublish: vi.fn(), remove: vi.fn() }));
vi.mock('@feddit-core/core/custom-pages/read', () => ({ listCustomPages: core.list, readCustomPage: core.read }));
vi.mock('@feddit-core/core/custom-pages/write', () => ({
  saveCustomPageAs: core.save,
  publishCustomPageAs: core.publish,
  unpublishCustomPageAs: core.unpublish,
  deleteCustomPageAs: core.remove,
}));
vi.mock('@feddit-core/core/identity/handles', () => ({ localHandles: localHandlesStub }));

const id = '019a0000-0000-7000-8000-0000000000aa';
const events: CustomPageRow = {
  id,
  title: 'Events',
  address: 'events',
  shown: 'inside',
  status: 'changed',
  version: 3,
  published: { title: 'Event', address: 'event', at: '2026-12-01T10:00:00.000Z', by: 'avery' },
  edited: { at: '2026-12-02T10:00:00.000Z', by: 'juno' },
};
const draft = { title: 'Events', address: 'events', shown: 'inside', code: '<h1>Winter</h1>' };
const admin = () => expect.objectContaining({ siteRole: 'admin' });

beforeEach(() => {
  vi.resetAllMocks();
  core.list.mockImplementation(refusedUnlessAdmin({ pages: [events] }));
  core.read.mockImplementation(refusedUnlessAdmin({ page: { ...events, code: draft.code } }));
  core.save.mockImplementation(refusedUnlessAdmin({ id, version: 4 }));
  core.publish.mockImplementation(refusedUnlessAdmin({ revisionId: id }));
  core.unpublish.mockImplementation(refusedUnlessAdmin({}));
  core.remove.mockImplementation(refusedUnlessAdmin({}));
});

test('reading needs admin:read, every change admin:settings, and an admin of now', async () => {
  await expectScopes([listPages, getPage], [createPage, savePage, publishPage, unpublishPage, deletePage], 'admin:settings');
  expect(await callOperation(deletePage, { caller: memberCaller(), params: { id } })).toMatchObject(refusal('auth.admin_required', 403));
});

test('the list says where each page stands, without code; one page has its code', async () => {
  const listed = await callOperation(listPages, { caller: adminCaller() });
  expect(listed).toMatchObject({
    status: 200,
    body: { items: [{ id, status: 'changed', version: 3, published: { address: 'event', by: 'avery@feddit.test' } }] },
  });
  expect(JSON.stringify(listed.body)).not.toContain('code');
  expect(await callOperation(getPage, { caller: adminCaller(), params: { id } })).toMatchObject({
    status: 200,
    body: { code: draft.code, edited: { by: 'juno@feddit.test' } },
  });
});

test('create, save, publish, unpublish and delete reach core with the version they were made from', async () => {
  const caller = adminCaller();
  expect(await callOperation(createPage, { caller, body: draft })).toMatchObject({ status: 201, body: { id } });
  expect(core.save).toHaveBeenLastCalledWith(admin(), null, draft);
  expect((await callOperation(savePage, { caller, params: { id }, body: { ...draft, version: 3 } })).status).toBe(200);
  expect(core.save).toHaveBeenLastCalledWith(admin(), { id, version: 3 }, draft);
  expect((await callOperation(publishPage, { caller, params: { id }, body: { version: 4 } })).status).toBe(200);
  expect(core.publish).toHaveBeenLastCalledWith(admin(), id, 4);
  expect((await callOperation(unpublishPage, { caller, params: { id } })).status).toBe(204);
  expect((await callOperation(deletePage, { caller, params: { id } })).status).toBe(204);
});

test('fields of the wrong form, a save that names no version, and core’s refusals each have their status', async () => {
  const caller = adminCaller();
  for (const body of [{ ...draft, title: '' }, { ...draft, shown: 'popup' }, { ...draft, address: 'x'.repeat(65) }, { title: 'Events' }])
    expect(await callOperation(createPage, { caller, body })).toMatchObject(refusal('form.invalid', 422));
  expect(await callOperation(savePage, { caller, params: { id }, body: draft })).toMatchObject(refusal('form.invalid', 422));
  expect(await callOperation(publishPage, { caller, params: { id }, body: {} })).toMatchObject(refusal('form.invalid', 422));
  for (const [reason, status] of [
    ['custom_page.changed', 409],
    ['custom_page.address_taken', 409],
    ['custom_page.limit', 409],
    ['custom_page.too_large', 413],
    ['custom_page.address_reserved', 422],
    ['target.not_found', 404],
  ] as const) {
    core.save.mockResolvedValueOnce({ ok: false, reason });
    expect(await callOperation(savePage, { caller, params: { id }, body: { ...draft, version: 3 } })).toMatchObject(
      refusal(reason, status),
    );
  }
});
