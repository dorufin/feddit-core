import { findSiteImage } from '@feddit-core/core/settings/site-images';
import { absent, imageResponse } from '../-image-response.ts';

// GET and HEAD /media/site/<hash>: the site's logo, dark logo or favicon, public and read without a session. The address
// is the content's hash, so an answer never goes stale: a new picture has a new address. One taken away is a 404 here,
// though a browser or a shared cache that has it may keep it.

export const SITE_IMAGE_CACHE = 'public, max-age=31536000, immutable';

export async function siteImageResponse(hash: string, request: Pick<Request, 'method' | 'headers'>): Promise<Response> {
  const image = await findSiteImage(hash, { withBody: request.method !== 'HEAD' });
  return image ? imageResponse({ ...image, sha256: image.hash }, SITE_IMAGE_CACHE, request) : absent();
}
