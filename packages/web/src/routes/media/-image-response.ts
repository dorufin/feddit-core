// What the routes that serve stored images answer alike: an uploaded image (-serve.ts) and the site's own pictures (site/-serve.ts).

/** The one 404, identical for every reason. */
export const absent = () =>
  new Response('Not found\n', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });

type Stored = { mimeType: string; sha256: string; byteSize: number; body: Uint8Array | null };

/** The image as its stored type and nothing else, a 304 for a matching ETag, and no body for a HEAD. */
export function imageResponse(image: Stored, cacheControl: string, request: Pick<Request, 'method' | 'headers'>): Response {
  const etag = `"${image.sha256}"`;
  const headers = {
    'content-type': image.mimeType,
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
    'cache-control': cacheControl,
    etag,
  };
  if (
    request.headers
      .get('if-none-match')
      ?.split(',')
      .some((tag) => tag.trim() === etag)
  )
    return new Response(null, { status: 304, headers });
  return new Response(request.method === 'HEAD' ? null : Buffer.from(image.body ?? new Uint8Array()), {
    status: 200,
    headers: { ...headers, 'content-length': String(image.byteSize) },
  });
}
