import { unreadCap } from '@feddit-core/core/notifications/view';
import type { SessionView } from '@feddit-core/schema/session';
import {
  isBuiltinSectionId,
  isExternalHref,
  sidebarFor,
  type ShownEntry,
  type ShownSection,
  type ShownSidebar,
  type SidebarViewer,
} from '@feddit-core/schema/sidebar';
import type { SidebarIconName } from '@feddit-core/schema/sidebar-icons';
import { CircleHelpIcon, type IconProps } from '@feddit-core/ui/components/icons';
import { Menu } from '@feddit-core/ui/components/menu';
import { Sidebar } from '@feddit-core/ui/components/sidebar';
import { Text } from '@feddit-core/ui/components/text';
import { Tooltip } from '@feddit-core/ui/components/tooltip';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, type ComponentType, type ReactNode } from 'react';
import { useTranslate } from '../i18n/use-translate.ts';
import { openInRouter } from './client-links.ts';
import type { ShellData, SidebarCommunity } from './data.ts';
import { useSectionFolds } from './side-state.ts';
import { builtinRow, builtinSectionLabel } from './sidebar-builtins.ts';
import { pageGlyphs, type GlyphOf } from './sidebar-icons.ts';
import { SidebarCommunities } from './sidebar-communities.tsx';

/** A count as the badges print it: "99+" from the cap on. */
export const badgeText = (count: number) => (count >= unreadCap ? `${unreadCap - 1}+` : String(count));

/** A page in the site section and, folded, in the rail's foot menu; `newTab` opens it in a new tab. */
export type SitePage = { id: string; href: string; label: string; icon?: ComponentType<IconProps>; newTab?: boolean };

/** A row's link with `target` set (the shell adds it: Sidebar.NavItem has none), so the browser opens it in a new tab. */
const newTabClass = 'pb-nav__new-tab';

/** Opens `href` as a link of the sidebar's would: in a new tab, else through the router or with a page load. */
function openSitePage(router: ReturnType<typeof useRouter>, { href, newTab }: SitePage) {
  if (newTab) window.open(href, '_blank', 'noopener,noreferrer');
  else openInRouter(router, href);
}

/**
 * Folded into the icon rail, the site's pages are one menu at the rail's foot (Mux's Sidebar.Footer, which
 * stays in view while the rail scrolls), named by the site section's heading and by a tooltip, as Commons has it,
 * rather than more icons. It is rendered with the column's list, open or folded, so it can fade in and out as the
 * sidebar folds; shell.css shows it only in the rail. With scripts off the menu cannot open, so shell.css
 * shows the section in the rail instead. A page without an icon shows its name alone.
 */
export function SiteMenu({ siteName, pages }: { siteName: string; pages: readonly SitePage[] }) {
  const router = useRouter();
  return (
    <Sidebar.Footer className="pb-side__foot">
      <Menu.Root>
        <Tooltip
          placement="end"
          content={siteName}
          trigger={
            <Menu.Trigger iconOnly aria-label={siteName}>
              <CircleHelpIcon />
            </Menu.Trigger>
          }
        />
        <Menu.Popup placement="end-bottom">
          <Menu.List aria-label={siteName}>
            {pages.map((page) => (
              <Menu.Item key={page.id} id={page.id} textValue={page.label} onAction={() => openSitePage(router, page)}>
                <span className="pb-side__site-item">
                  {page.icon && <page.icon />}
                  {page.label}
                </span>
              </Menu.Item>
            ))}
          </Menu.List>
        </Menu.Popup>
      </Menu.Root>
    </Sidebar.Footer>
  );
}

/** Who the shell's data says is looking, for the sidebar's rules: signed in, staff, and moderating a community. */
export const sidebarViewer = (session: SessionView | null, shell: Pick<ShellData, 'reportCount' | 'moderating'>): SidebarViewer => ({
  signedIn: session !== null,
  staff: shell.reportCount !== null,
  moderates: shell.moderating > 0,
});

/** What the sidebar draws besides its layout: the communities' rows, the queue's count and the site's name. */
export type SidebarContent = {
  siteName: string;
  local: readonly SidebarCommunity[];
  remote: readonly SidebarCommunity[];
  reportCount: number | null;
  signedIn: boolean;
};

/**
 * The sidebar's navigation (Commons) as `sidebar` has it, the layout an admin chose (schema sidebar.ts), as the
 * viewer sees it: the top items, then each section after a Mux divider, with an admin's dividers between rows. By
 * default the feeds; Moderation (the queue, for moderators and admins); the viewer's communities (a signed-out
 * visitor's: the local ones; sidebar-communities.tsx), then the directory; and the site's own pages under the site's
 * name. Mux's NavList names the landmark (`navLabel`). With `foldable` (the column) a section's heading folds it,
 * remembered in this browser, and folded into the rail the site section's pages move to the foot menu; the phone
 * drawer adds the account's section (`extra`) and nothing folds; the editor's preview draws it with its own name.
 * Each marks the current page itself.
 */
export function SidebarNav({
  sidebar,
  content,
  pathname,
  extra,
  foldable = false,
  navLabel,
  glyphOf,
}: {
  sidebar: ShownSidebar;
  content: SidebarContent;
  /** Each icon by name: the page's (sidebar-icons.ts), or the editor's whole set. */
  glyphOf: GlyphOf;
  pathname: string;
  extra?: ReactNode;
  foldable?: boolean;
  navLabel?: string;
}) {
  const { t } = useTranslate();
  const folds = useSectionFolds();
  // A row's icon; none for null (the rail then shows the label's first letter).
  const iconOf = (name: SidebarIconName | null | undefined) => (name ? glyphOf(name) : undefined);
  // A link that opens a new tab gets its target here, after each render: Mux's NavItem draws the link itself. Only in
  // this list, which has hydrated by the time its effect runs; elsewhere the page may still be hydrating.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    for (const link of list.current?.querySelectorAll<HTMLAnchorElement>(`.${newTabClass} a.muxui-sidebar__nav-link`) ?? []) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
  });
  // The count's word is hidden text, so the link's name starts with what it shows (axe label-content-name-mismatch).
  const count = (value: number, word: string) =>
    value > 0 ? (
      <>
        {badgeText(value)}
        <Text className="pb-sr"> {word}</Text>
      </>
    ) : undefined;
  /** A row as a page: built-in or an admin's link. Null for a divider and the communities list. */
  const pageOf = (entry: ShownEntry): SitePage | null => {
    if (entry.kind === 'divider') return null;
    if (entry.kind === 'link')
      return { id: entry.id, href: entry.href, label: entry.label, icon: iconOf(entry.icon), ...(entry.newTab && { newTab: true }) };
    const row = builtinRow(t, entry.id);
    if (row.href === null) return null;
    return {
      id: entry.id,
      href: row.href,
      label: entry.label ?? row.label,
      icon: iconOf(entry.icon === undefined ? row.icon : entry.icon),
    };
  };
  const row = (entry: ShownEntry) => {
    if (entry.kind === 'divider') return <Sidebar.NavDivider key={entry.id} />;
    if (entry.kind === 'builtin' && entry.id === 'community-list')
      return (
        <SidebarCommunities key={entry.id} local={content.local} remote={content.remote} pathname={pathname} signedIn={content.signedIn} />
      );
    const page = pageOf(entry);
    if (!page) return null;
    // Without an icon Mux draws the label's first letter, which is in the link's text.
    return (
      <Sidebar.NavItem
        key={page.id}
        href={page.href}
        icon={page.icon}
        current={pathname === page.href}
        external={entry.kind === 'link' && isExternalHref(page.href)}
        badge={entry.kind === 'builtin' && entry.id === 'queue' ? count(content.reportCount ?? 0, t('shell', 'you.open')) : undefined}
        className={page.newTab ? newTabClass : undefined}
      >
        {page.label}
      </Sidebar.NavItem>
    );
  };
  const labelOf = (section: ShownSection) =>
    section.label ??
    (section.kind === 'builtin' && isBuiltinSectionId(section.id) ? builtinSectionLabel(t, section.id, content.siteName) : '');
  // A section's title is a button that folds it, in the column; never closed in the server's page.
  const sectionProps = (section: ShownSection) => {
    const label = labelOf(section);
    return foldable
      ? {
          label,
          collapsible: true,
          expanded: folds.isOpen(section.id),
          onExpandedChange: (open: boolean) => folds.setOpen(section.id, open),
        }
      : { label };
  };
  const site = sidebar.sections.find((section) => section.kind === 'builtin' && section.id === 'site');
  const sitePages = site?.items.flatMap((entry) => pageOf(entry) ?? []) ?? [];

  return (
    <>
      <Sidebar.NavList ref={list} className="pb-nav" navLabel={navLabel ?? t('shell', 'nav.label')}>
        {sidebar.top.map(row)}
        {/* A Mux divider before each section. */}
        {sidebar.sections.map((section) => [
          <Sidebar.NavDivider key={`${section.id}-divider`} />,
          <Sidebar.Section key={section.id} className={section === site ? 'pb-nav__site' : undefined} {...sectionProps(section)}>
            {section.items.map(row)}
          </Sidebar.Section>,
        ])}
        {extra}
      </Sidebar.NavList>
      {foldable && site && sitePages.length > 0 && <SiteMenu siteName={labelOf(site)} pages={sitePages} />}
    </>
  );
}

/**
 * The shell's sidebar: the layout the server worked out for this viewer (shell data `sidebar`), else the default
 * sidebar for them. The shell renders it in the column, where its sections fold, and in the phone drawer.
 */
export function Navigation({
  session,
  shell,
  pathname,
  extra,
  foldable = false,
}: {
  session: SessionView | null;
  shell: ShellData;
  pathname: string;
  extra?: ReactNode;
  foldable?: boolean;
}) {
  const sidebar = shell.sidebar ?? sidebarFor(null, sidebarViewer(session, shell));
  const content: SidebarContent = {
    siteName: shell.siteName,
    local: shell.local,
    remote: shell.remote,
    reportCount: shell.reportCount,
    signedIn: session !== null,
  };
  return (
    <SidebarNav
      sidebar={sidebar}
      content={content}
      pathname={pathname}
      extra={extra}
      foldable={foldable}
      glyphOf={pageGlyphs(shell.sidebarGlyphs)}
    />
  );
}
