import { createFileRoute, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { pageSession } from '../../server/auth.ts';
import { useRouteHydrated } from '../../shell/hydration.ts';
import { adminPath, adminPaths } from '../../shell/paths.ts';
import { useFirstTabOnWide } from '../../shell/use-first-tab.ts';
import { areaPage } from '../../shell/area-page.ts';
import { accessOf } from './settings/-access.ts';

// /admin: the admin tabs as a page (the layout's column as a list, `list`), where a phone opens Admin; a computer
// shows them in the column beside every admin page as well, so there it moves on to Settings (useFirstTabOnWide).
// Only an admin has it: an admin whose two-factor is missing goes to Settings, which says what to do, and anyone
// else to the report queue, a moderator's one admin page (which turns away anyone who moderates nothing).
const loadAdminList = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await pageSession();
  if (!session) throw redirect({ to: '/auth/sign-in', search: { redirect: adminPath } });
  const access = accessOf(session);
  if (access === 'ok') return null;
  throw redirect({ to: access === 'not-admin' ? adminPaths.reports : adminPaths.settings });
});

export const Route = createFileRoute('/admin/')({
  loader: () => loadAdminList(),
  staticData: areaPage({ title: (t) => t('shell', 'account.admin'), list: true }),
  component: Admin,
});

function Admin() {
  useRouteHydrated();
  useFirstTabOnWide(adminPaths.settings);
  return null;
}
