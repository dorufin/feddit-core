import { type } from 'arktype';
import { siteImageSlots, siteImageTypes } from '../site-images.ts';

// /api/v1/admin/settings/images/{slot}: the site's logo, its dark-mode logo and its favicon.

export const SiteImageParams = type({ '+': 'reject', slot: type.enumerated(...siteImageSlots) });

export const SiteImageBody = type({
  '+': 'reject',
  data: type(/^[A-Za-z0-9+/]+={0,2}$/).describe('an image file in base64 (no data: prefix), at most 1 MB before encoding'),
});

const SiteImageView = type({
  /** Where anyone can load it; it changes with the picture. */
  url: 'string',
  type: type.enumerated(...siteImageTypes),
  width: 'number.integer > 0',
  height: 'number.integer > 0',
});

/** Each slot's picture, null for none: the dark logo then falls back to the logo, and the logo and favicon to the app's own. */
export const SiteImagesView = type({
  logo: SiteImageView.or('null'),
  logo_dark: SiteImageView.or('null'),
  favicon: SiteImageView.or('null'),
});
