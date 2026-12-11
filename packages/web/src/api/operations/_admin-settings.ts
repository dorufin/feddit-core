import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { settingsOverview } from '@feddit-core/core/settings/overview';
import { SettingValues, type SiteSettingsView } from '@feddit-core/schema/api/admin-settings';
import { siteSettings } from '@feddit-core/schema/site-settings';
import { unwrap } from '../problem.ts';

/** Each setting's value when no row exists, checked once against the API's shapes. */
const defaults = SettingValues.assert(Object.fromEntries(Object.entries(siteSettings).map(([key, setting]) => [key, setting.default])));

export async function settingsView(principal: ActingPrincipal): Promise<typeof SiteSettingsView.infer> {
  const { values, unreadable } = unwrap(await settingsOverview(principal));
  return { values, defaults, unreadable };
}
