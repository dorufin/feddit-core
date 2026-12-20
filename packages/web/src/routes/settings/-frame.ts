import { hasTokens } from '@feddit-core/core/identity/api-tokens';
import { readSetting } from '@feddit-core/core/settings/read';
import { createServerFn } from '@tanstack/react-start';
import { pageSession } from '../../server/auth.ts';

/**
 * What the settings frame needs beyond the page it holds (settings/route.tsx): whether the API tokens tab shows, and
 * whether the Invites tab does. Tokens shows while the site's API is on, and whenever the account has tokens, so they
 * can always be found and revoked; Invites for an admin account, two-factor or not (the page it opens says what to do).
 */
export const loadSettingsFrame = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await pageSession();
  const admin = session?.role === 'admin';
  if (await readSetting('api.enabled')) return { tokensTab: true, admin };
  return { tokensTab: session !== null && (await hasTokens(session.view.userId)), admin };
});
