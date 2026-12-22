import { SectionTabs } from '@feddit-core/ui/components/section-tabs';
import { TabColumn } from '@feddit-core/ui/components/tab-column';
import { getRouteApi, useRouterState } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslate } from '../../i18n/use-translate.ts';
import { adminPath, adminPaths } from '../../shell/paths.ts';
import { PageHeader } from '../../shell/view-header.tsx';

// The staff pages in the Commons frame: the page's name is the h1 in the frame's view header
// (PageHeader, shell/view-header.tsx), with the admin tabs beside the page (AdminFrame, drawn by route.tsx).

const root = getRouteApi('__root__');

const tabs = [
  { key: 'settings', href: adminPaths.settings },
  { key: 'pages', href: adminPaths.pages },
  { key: 'sidebar', href: adminPaths.sidebar },
  { key: 'communities', href: adminPaths.communities },
  { key: 'reports', href: adminPaths.reports },
  { key: 'bans', href: adminPaths.bans },
  { key: 'peers', href: adminPaths.peers },
  { key: 'media', href: adminPaths.media },
  { key: 'registration', href: adminPaths.registration },
  { key: 'sign-in', href: adminPaths.signIn },
  { key: 'custom-code', href: adminPaths.customCode },
  { key: 'admins', href: adminPaths.admins },
] as const;

/** The admin tabs' items: every tab, the one shown (or a page under it, such as a question) current. */
function useTabItems() {
  const { t } = useTranslate();
  const pathname = useRouterState({ select: (state) => state.location.pathname }).replace(/\/+$/, '');
  const items = tabs.map(({ key, href }) => ({
    key,
    to: href,
    label: t('shell', `admin.tab.${key}`),
    active: pathname === href || pathname.startsWith(`${href}/`),
  }));
  const current = items.find((item) => item.active);
  // A phone's link up: from a tab to the Admin list, from a page under a tab to that tab.
  const up =
    current && current.to !== pathname ? { href: current.to, name: current.label } : { href: adminPath, name: t('shell', 'account.admin') };
  return { label: t('shell', 'admin.tabs'), items, up };
}

/**
 * A moderator who is not an admin has one admin page, Reports: its tab alone, as a bar under the page's
 * name (SectionTabs), rather than a column of one tab. Anyone else gets none; each page says who may see it.
 */
function ModeratorTabs() {
  const { shell } = root.useLoaderData();
  const { label, items } = useTabItems();
  if (shell.reportCount === null) return null;
  return <SectionTabs aria-label={label} items={items.filter(({ key }) => key === 'reports')} />;
}

/**
 * The admin pages' frame, which the admin layout route draws around each of them (route.tsx), so it stays mounted
 * from one page to the next: a <main> holding the view header with the page's name, then for an admin the admin tabs
 * in a column beside the page (TabColumn: real links, since each tab is its own route and Mux Tabs are buttons). On a
 * phone the tabs give way to a link up to /admin, which lists them (`list`). Anyone else gets the page under its name,
 * with a moderator's Reports tab (ModeratorTabs). Each page still checks who may see it (signed out, not an admin,
 * two-factor off); this only chooses the tabs. `root` on the queue; `busy` while a page's loading host stands in for
 * it (-pending.tsx).
 */
export function AdminFrame({
  title,
  root: top,
  list = false,
  busy,
  children,
}: {
  title: string;
  root?: boolean;
  list?: boolean;
  busy?: boolean;
  children: ReactNode;
}) {
  const { session } = root.useLoaderData();
  const tabs = useTabItems();
  if (session?.siteRole !== 'admin')
    return (
      <main className="adm-main" aria-busy={busy || undefined}>
        <PageHeader title={title} root={top} />
        <ModeratorTabs />
        <div className="pb-page">{children}</div>
      </main>
    );
  return (
    <main className="adm-main" aria-busy={busy || undefined}>
      <PageHeader title={title} root={top} up={list ? undefined : tabs.up} />
      <TabColumn aria-label={tabs.label} items={tabs.items} className="pb-page" list={list}>
        {children}
      </TabColumn>
    </main>
  );
}
