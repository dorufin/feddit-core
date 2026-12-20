import { createFileRoute, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { pageSession } from '../../server/auth.ts';
import { areaPage } from '../../shell/area-page.ts';
import { useRouteHydrated } from '../../shell/hydration.ts';
import { settingsPath } from '../../shell/paths.ts';
import { useFirstTabOnWide } from '../../shell/use-first-tab.ts';
import { settingsHead } from './-head.ts';

// /settings: the settings tabs as a page (the layout's column as a list, `list`), where a phone opens Settings; a
// computer shows them in the column beside every settings page as well, so there it moves on to Account
// (useFirstTabOnWide).
const loadSettingsList = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await pageSession();
  if (!session) throw redirect({ to: '/auth/sign-in', search: { redirect: settingsPath } });
  return null;
});

export const Route = createFileRoute('/settings/')({
  loader: () => loadSettingsList(),
  head: settingsHead,
  staticData: areaPage({ title: (t) => t('settings', 'nav.label'), list: true }),
  component: SettingsList,
});

function SettingsList() {
  useRouteHydrated();
  useFirstTabOnWide('/settings/account');
  return null;
}
