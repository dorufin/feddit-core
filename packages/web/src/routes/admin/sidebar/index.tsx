import { sidebarAdmin } from '@feddit-core/core/settings/sidebar';
import { createFileRoute, getRouteApi, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { setResponseStatus } from '@tanstack/react-start/server';
import { pageSession, principalOf } from '../../../server/auth.ts';
import { areaPage } from '../../../shell/area-page.ts';
import { loadShellData } from '../../../shell/data.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { adminPaths } from '../../../shell/paths.ts';
import { SidebarEditor } from '../../../shell/sidebar-editor/editor.tsx';
import editorCss from '../../../shell/sidebar-editor/editor.css?url';
import type { SidebarContent } from '../../../shell/sidebar.tsx';
import { adminPending } from '../-pending.tsx';
import { accessOf } from '../settings/-access.ts';
import { adminHead } from '../settings/-head.ts';
import { AccessNotice } from '../settings/-ui.tsx';

// /admin/sidebar (mocks A and C, "settings page first", 2026-12-21): the sidebar editor (shell/sidebar-editor/) with
// its preview as a signed-out visitor, a signed-in reader and staff. Any admin with two-factor on; the layout is saved
// by a server function that checks again (core settings/sidebar.ts). The preview's signed-out sidebar lists the
// local communities a visitor sees; the others, the admin's own.

const path = adminPaths.sidebar;
const root = getRouteApi('__root__');

const loadSidebarEditor = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await pageSession();
  if (!session) throw redirect({ to: '/auth/sign-in', search: { redirect: path } });
  const access = accessOf(session);
  if (access !== 'ok') {
    setResponseStatus(403);
    return { access } as const;
  }
  const read = await sidebarAdmin(principalOf(session.view));
  if (!read.ok) {
    setResponseStatus(403);
    return { access: 'not-admin' } as const;
  }
  const visitor = await loadShellData(null);
  return { access, layout: read.layout, visitor: { local: visitor.local, remote: visitor.remote } } as const;
});

export const Route = createFileRoute('/admin/sidebar/')({
  loader: () => loadSidebarEditor(),
  head: (context) => ({ ...adminHead('sidebar.title')(context), links: [{ rel: 'stylesheet', href: editorCss }] }),
  staticData: areaPage({ title: (t) => t('admin', 'sidebar.title') }),
  pendingComponent: adminPending('list'),
  component: SidebarPage,
});

function SidebarPage() {
  const data = Route.useLoaderData();
  const { shell } = root.useLoaderData();
  useRouteHydrated();
  if (data.access !== 'ok') return <AccessNotice access={data.access} />;
  const own: SidebarContent = { siteName: shell.siteName, local: shell.local, remote: shell.remote, reportCount: null, signedIn: true };
  const contents = {
    out: { ...own, ...data.visitor, signedIn: false },
    in: own,
    staff: { ...own, reportCount: shell.reportCount ?? 0 },
  };
  return <SidebarEditor saved={data.layout} siteName={shell.siteName} contents={contents} />;
}
