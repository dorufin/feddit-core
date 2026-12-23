import { clearSiteImageAs, readSiteImages } from '@feddit-core/core/settings/site-images';
import { SiteImageParams, SiteImagesView } from '@feddit-core/schema/api/admin-site-images';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { siteImagesView } from './_admin-settings.ts';

export const operation = defineOperation({
  method: 'DELETE',
  path: '/admin/settings/images/{slot}',
  scope: 'admin:settings',
  summary: "Take away the site's logo, dark-mode logo or favicon, back to the fallback; one that is not set stays so. Answers all three.",
  params: SiteImageParams,
  response: SiteImagesView,
  handle: async ({ caller, params }) => {
    unwrap(await clearSiteImageAs(caller.principal, params.slot));
    return siteImagesView(await readSiteImages());
  },
});
