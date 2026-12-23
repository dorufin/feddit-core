// The site's own pictures (admin settings, "Logo and favicon"): a logo, one for dark mode and a favicon. Which picture
// each slot uses is one site_settings row outside the settings contract, as the sidebar's is, and the bytes are a table
// of their own (core settings/site-images.ts). Free of any validator, so the shell and the admin form can use it.

/** As the admin API names them in its paths and answers. */
export const siteImageSlots = ['logo', 'logo_dark', 'favicon'] as const;
export type SiteImageSlot = (typeof siteImageSlots)[number];

/** What a logo may be; a favicon is a PNG. */
export const siteImageTypes = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type SiteImageType = (typeof siteImageTypes)[number];

/** The most a picture may weigh as sent. */
export const siteImageMaxBytes = 1024 * 1024;
/** The least a favicon, which is square, may measure a side: the phone home screen's icon. */
export const faviconMinSide = 180;

/** A slot's picture: the SHA-256 of its stored bytes in lowercase hex, its type, and its size in pixels as a browser shows it. */
export type SiteImage = { hash: string; type: SiteImageType; width: number; height: number };
export type SiteImages = Record<SiteImageSlot, SiteImage | null>;

/** Where the site serves a picture (web routes/media/site/$hash.ts). A new picture has a new address. */
export const siteImagePath = (hash: string) => `/media/site/${hash}`;
