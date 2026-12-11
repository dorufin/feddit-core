import { readSetting } from '@feddit-core/core/settings/read';
import { createServerFn } from '@tanstack/react-start';

/** What every settings tab's layout needs beyond its own page: whether the API tokens tab shows (site setting api.enabled). */
export const loadSettingsFrame = createServerFn({ method: 'GET' }).handler(async () => ({ api: await readSetting('api.enabled') }));
