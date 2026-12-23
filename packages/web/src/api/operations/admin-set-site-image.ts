import { readSiteImages, setSiteImageAs } from '@feddit-core/core/settings/site-images';
import { SiteImageBody, SiteImageParams, SiteImagesView } from '@feddit-core/schema/api/admin-site-images';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { siteImagesView } from './_admin-settings.ts';

export const operation = defineOperation({
  method: 'PUT',
  path: '/admin/settings/images/{slot}',
  scope: 'admin:settings',
  summary:
    "Set the site's logo, dark-mode logo or favicon, live at once. A logo is a PNG, JPEG or WebP, a favicon a square PNG of at least 180 by 180 pixels; 1 MB at most, not animated. Answers all three.",
  params: SiteImageParams,
  body: SiteImageBody,
  // 1 MB is 1.34 MB in base64; the room above it lets a file a little too large hear site_image.too_large.
  bodyLimit: 1.5 * 1024 * 1024,
  response: SiteImagesView,
  handle: async ({ caller, params, body }) => {
    unwrap(await setSiteImageAs(caller.principal, params.slot, Buffer.from(body.data, 'base64')));
    return siteImagesView(await readSiteImages());
  },
});
