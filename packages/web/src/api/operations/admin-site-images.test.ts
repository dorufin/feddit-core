import { beforeEach, expect, test, vi } from 'vitest';
import { apiOperations } from '../../registry/api-operations.gen.ts';
import { openApiDocument } from '../openapi.ts';
import { callOperation } from '../testing.ts';
import { adminCaller, expectScopes, localHandlesStub, memberCaller, refusal, refusedUnlessAdmin } from './_admin-testing.ts';
import { operation as clearImage } from './admin-clear-site-image.ts';
import { operation as setImage } from './admin-set-site-image.ts';

const core = vi.hoisted(() => ({ read: vi.fn(), set: vi.fn(), clear: vi.fn() }));
vi.mock('@feddit-core/core/settings/site-images', () => ({
  readSiteImages: core.read,
  setSiteImageAs: core.set,
  clearSiteImageAs: core.clear,
}));
vi.mock('@feddit-core/core/identity/handles', () => ({ localHandles: () => localHandlesStub() }));

const hash = 'ab'.repeat(32);
const data = Buffer.from('a picture').toString('base64');

beforeEach(() => {
  vi.resetAllMocks();
  core.read.mockResolvedValue({ logo: { hash, type: 'image/png', width: 120, height: 30 }, logo_dark: null, favicon: null });
  core.set.mockImplementation(refusedUnlessAdmin({ changed: true }));
  core.clear.mockImplementation(refusedUnlessAdmin({ changed: true }));
});

test('setting and clearing need admin:settings and an admin', async () => {
  await expectScopes([], [setImage, clearImage], 'admin:settings');
  for (const operation of [setImage, clearImage])
    expect(await callOperation(operation, { caller: memberCaller(), params: { slot: 'logo' } })).toMatchObject(
      refusal('auth.admin_required', 403),
    );
  expect(core.set).not.toHaveBeenCalled();
});

test('a picture reaches core as its bytes, and both answer all three slots with addresses and sizes', async () => {
  const images = {
    logo: { url: `https://feddit.test/media/site/${hash}`, type: 'image/png', width: 120, height: 30 },
    logo_dark: null,
    favicon: null,
  };
  expect(await callOperation(setImage, { caller: adminCaller(), params: { slot: 'logo_dark' }, body: { data } })).toMatchObject({
    status: 200,
    body: images,
  });
  expect(core.set).toHaveBeenCalledWith(expect.objectContaining({ siteRole: 'admin' }), 'logo_dark', Buffer.from('a picture'));
  expect(await callOperation(clearImage, { caller: adminCaller(), params: { slot: 'favicon' } })).toMatchObject({
    status: 200,
    body: images,
  });
  expect(core.clear).toHaveBeenCalledWith(expect.objectContaining({ siteRole: 'admin' }), 'favicon');
});

test('an unknown slot and a body that is not base64 are refused before core; its refusals keep their reason', async () => {
  for (const [slot, body] of [
    ['banner', { data }],
    ['logo', {}],
    ['logo', { data: '' }],
    ['logo', { data: `data:image/png;base64,${data}` }],
    ['logo', { data, type: 'image/png' }],
  ] as const)
    expect(await callOperation(setImage, { caller: adminCaller(), params: { slot }, body })).toMatchObject(refusal('form.invalid', 422));
  expect(core.set).not.toHaveBeenCalled();

  for (const [reason, status] of [
    ['site_image.too_large', 413],
    ['site_image.favicon_not_square', 422],
  ] as const) {
    core.set.mockResolvedValue({ ok: false, reason });
    expect(await callOperation(setImage, { caller: adminCaller(), params: { slot: 'favicon' }, body: { data } })).toMatchObject(
      refusal(reason, status),
    );
  }
});

test('this operation and the saves of a custom page alone raise the body limit, this one far enough for 1 MB in base64; the document lists both', async () => {
  expect(apiOperations.filter((operation) => operation.bodyLimit).map(({ method, path }) => `${method} ${path}`)).toEqual([
    'POST /admin/custom-pages',
    'PUT /admin/custom-pages/{id}',
    'PUT /admin/settings/images/{slot}',
  ]);
  const full = JSON.stringify({ data: Buffer.alloc(1024 * 1024).toString('base64') });
  expect(setImage.bodyLimit).toBeGreaterThan(full.length);
  expect(await callOperation(setImage, { caller: adminCaller(), params: { slot: 'logo' }, body: JSON.parse(full) })).toMatchObject({
    status: 200,
  });

  const { paths } = openApiDocument(apiOperations, { origin: 'https://feddit.test', version: '0.1.0' });
  expect(Object.keys(paths['/admin/settings/images/{slot}'] ?? {}).sort()).toEqual(['delete', 'put']);
});
