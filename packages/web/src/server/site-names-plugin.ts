import { siteNames } from '@feddit-core/core/site-names';
import { definePlugin } from 'nitro';

// A Nitro plugin (vite.config.ts), like render-cap-plugin.ts: AUTH_KEY_LABEL and COOKIE_PREFIX are
// checked before the server listens, so a value they refuse stops the process at startup instead of
// failing every request that signs in or reads a cookie.
export const checkSiteNames = () => {
  siteNames();
};

export default definePlugin(checkSiteNames);
