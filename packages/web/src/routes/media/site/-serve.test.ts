import { expect, test, vi } from 'vitest';

const findSiteImage = vi.hoisted(() => vi.fn());
vi.mock('@feddit-core/core/settings/site-images', () => ({ findSiteImage }));
const { siteImageResponse } = await import('./-serve.ts');

const body = Buffer.from('bytes');
const image = { mimeType: 'image/webp', hash: 'ab'.repeat(32), byteSize: body.length, body };
const ask = (headers: Record<string, string> = {}, method = 'GET') => ({ method, headers: new Headers(headers) });

test('a picture is served with exactly these headers, for good, and a HEAD without its bytes', async () => {
  findSiteImage.mockResolvedValue(image);
  const response = await siteImageResponse(image.hash, ask());
  expect(response.status).toBe(200);
  expect(Buffer.from(await response.arrayBuffer())).toEqual(body);
  const headers = {
    'content-type': 'image/webp',
    'content-length': String(body.length),
    'cache-control': 'public, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
    etag: `"${image.hash}"`,
  };
  expect(Object.fromEntries(response.headers)).toEqual(headers);

  findSiteImage.mockResolvedValue({ ...image, body: null });
  const head = await siteImageResponse(image.hash, ask({}, 'HEAD'));
  expect([head.status, Object.fromEntries(head.headers), await head.text()]).toEqual([200, headers, '']);
  expect(findSiteImage).toHaveBeenLastCalledWith(image.hash, { withBody: false });
  expect((await siteImageResponse(image.hash, ask({ 'if-none-match': `"${image.hash}"` }))).status).toBe(304);
});

test('an unknown hash is a 404 nobody caches', async () => {
  findSiteImage.mockResolvedValue(null);
  const response = await siteImageResponse('x', ask());
  expect([response.status, response.headers.get('cache-control')]).toEqual([404, 'no-store']);
});
