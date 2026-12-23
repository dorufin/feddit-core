import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { localHandles } from '@feddit-core/core/identity/handles';
import { settingsOverview } from '@feddit-core/core/settings/overview';
import { SettingValues, type SiteSettingsView } from '@feddit-core/schema/api/admin-settings';
import type { SiteImagesView } from '@feddit-core/schema/api/admin-site-images';
import { siteImagePath, type SiteImage, type SiteImages } from '@feddit-core/schema/site-images';
import { siteSettings } from '@feddit-core/schema/site-settings';
import { unwrap } from '../problem.ts';

/** Each setting's value when no row exists, checked once against the API's shapes. */
const defaults = SettingValues.assert(Object.fromEntries(Object.entries(siteSettings).map(([key, setting]) => [key, setting.default])));

/** The site's pictures as the API answers them, with absolute addresses. */
export async function siteImagesView({ logo, logo_dark, favicon }: SiteImages): Promise<typeof SiteImagesView.infer> {
  const { origin } = await localHandles();
  const view = (image: SiteImage | null) =>
    image && { url: `${origin}${siteImagePath(image.hash)}`, type: image.type, width: image.width, height: image.height };
  return { logo: view(logo), logo_dark: view(logo_dark), favicon: view(favicon) };
}

export async function settingsView(principal: ActingPrincipal): Promise<typeof SiteSettingsView.infer> {
  const { values, unreadable, images } = unwrap(await settingsOverview(principal));
  return { values, defaults, unreadable, images: await siteImagesView(images) };
}
