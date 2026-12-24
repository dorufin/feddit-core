import { findServable } from '@feddit-core/core/mediascan/serve';
import { absent, imageResponse } from './-image-response.ts';

// GET and HEAD /media/<id>: an uploaded image that scanned clean (lane SAFE). Everything else
// (pending, quarantined, blocked, failed, deleted, a malformed or unknown id) is one identical
// 404 that says nothing about which it was. The kill switches are ignored on purpose:
// federation peers fetch these URLs, and a switch is for new traffic, not for images already
// posted. Public and cacheable, so Cloudflare's CSAM tool can see the response (the remote
// proxy is `private` for the opposite reason); a takedown reaches caches within the 5 minutes.

export const MEDIA_MAX_AGE_SECONDS = 300;

export async function mediaResponse(id: string, request: Pick<Request, 'method' | 'headers'>): Promise<Response> {
  const image = await findServable(id, { withBody: request.method !== 'HEAD' });
  return image ? imageResponse(image, `public, max-age=${MEDIA_MAX_AGE_SECONDS}`, request) : absent();
}
