import type { SessionView } from '@feddit-core/schema/session';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { EdgeToggle } from '@feddit-core/ui/components/edge-toggle';
import {
  LogInIcon,
  SettingsIcon,
  ShieldCheckIcon,
  ShieldIcon,
  UserPlusIcon,
  UserRoundIcon,
  type IconProps,
} from '@feddit-core/ui/components/icons';
import { Link } from '@feddit-core/ui/components/link';
import { Sidebar } from '@feddit-core/ui/components/sidebar';
import { getRouteApi, useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useTranslate } from '../i18n/use-translate.ts';
import { AccountLinks, accountPages, signOutFormId } from './account.tsx';
import { ShellBanner } from './banner.tsx';
import { useSiteLook } from './site-look.ts';
import { servedBrandPack } from './brand-head.ts';
import { Brand } from './brand.tsx';
import type { ShellData } from './data.ts';
import { TopHeader } from './header.tsx';
import { adminPaths, directoryPaths, feedPaths, inboxPath, reportQueuePath } from './paths.ts';
import { useSideFold } from './side-state.ts';
import { Navigation } from './sidebar.tsx';
import { EditSidebarFoot, SidebarInlineEditor } from './sidebar-edit.tsx';
import { useSidebarEditing } from './sidebar-editor/inline-state.ts';
import { PhoneTabs } from './tab-bar.tsx';
import { ThemeToggle } from './theme-toggle.tsx';
import { DefaultViewHeader, FrameContext } from './view-header.tsx';

const root = getRouteApi('__root__');

/** Focuses the page's main landmark when focus is lost: on <body>, or on an element no longer shown. */
function focusPageIfLost() {
  // A link that stays in the page but is no longer shown counts as lost too: a phone's area list (TabColumn) hides
  // its tabs, the link used included, once a tab's page opens.
  // checkVisibility is missing before Safari 17.4: there, an element focus is still on counts as shown.
  const active = document.activeElement;
  if (active && active !== document.body && active.checkVisibility?.() !== false) return;
  const target = document.querySelector<HTMLElement>('#pb-main main') ?? document.getElementById('pb-main');
  if (!target) return;
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

/**
 * After a navigation that took focus with it (a drawer link, or Back with the drawer open: the
 * drawer and its button remount closed, see useDrawerKey), focus the new page's main landmark rather
 * than leave it on <body>. Runs once the new page has rendered; a navigation that leaves focus
 * where it was (a sidebar link) changes nothing.
 */
function useFocusLostToPage(pathname: string | undefined) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    focusPageIfLost();
  }, [pathname]);
}

/**
 * The phone drawer's key beside its path (Drawer). Mux's Sidebar.MobileTrigger has no close to call, so the shell
 * remounts it closed: on a new path; on a navigation that starts while it is open to another address of the same path
 * (a drawer link to Home from the feed at another sort, Back or Forward), after which focus it held goes to the page;
 * and on `close`, for a drawer link to the page already shown (useTapAgainForTop).
 */
function useDrawerKey() {
  const router = useRouter();
  const [key, setKey] = useState(0);
  const close = useCallback(() => setKey((count) => count + 1), []);
  useEffect(
    () =>
      router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
        if (!document.querySelector('.muxui-sidebar__mobile-dialog')) return;
        const page = (location: typeof toLocation) => pageOf({ pathname: location.pathname, search: location.searchStr });
        if (fromLocation && page(fromLocation) === page(toLocation)) return;
        close();
        const resolved = router.subscribe('onResolved', () => {
          resolved();
          focusPageIfLost();
        });
      }),
    [router, close],
  );
  return { key, close };
}

/**
 * An address as the page it shows: its path and search, less a feed's depth (`n`, routes/index/-feed/search.ts),
 * which says how many rows its list has loaded, not which page it is.
 */
function pageOf({ pathname, search }: { pathname: string; search: string }) {
  const params = new URLSearchParams(search);
  params.delete('n');
  return `${pathname}?${params}`;
}

/**
 * Tap again for top (Commons): a press on one of the frame's own links to the page already shown (the
 * sidebar's, the drawer's, the phone's tabs, the brand), a feed however deep its list has loaded, puts the
 * page at its top, without loading it again, and moves focus to its first post's title, else its main
 * landmark, so the next Tab carries on from the top rather than from the link used. A drawer link first
 * closes the drawer (`closeDrawer`), as a link to another page does, so focus can leave it for the page.
 */
function useTapAgainForTop(closeDrawer: () => void) {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        !link.closest('.pb-side, .pb-nav, .pb-tabbar, .pb-brand, .pb-bar-brand, .pb-drawer-brand')
      )
        return;
      if (link.origin !== location.origin || pageOf(link) !== pageOf(location)) return;
      event.preventDefault();
      // Synchronously, so the drawer's modal has let go of focus and scrolling before they move below.
      if (link.closest('.muxui-sidebar__mobile-dialog')) flushSync(closeDrawer);
      window.scrollTo({ top: 0 });
      const main = document.querySelector<HTMLElement>('#pb-main main');
      const target = main?.querySelector<HTMLElement>('.pb-post__title a[href]') ?? main;
      if (target && !target.matches('a[href]') && !target.hasAttribute('tabindex')) target.tabIndex = -1;
      target?.focus({ preventScroll: true });
    };
    // Captured on the document before the page's client-link listener, which would load the page again.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [closeDrawer]);
}

/**
 * The top destinations, which have no Back: the feeds, the inbox, the directory and the moderation queue (the
 * You page draws its own bar). A profile, the viewer's own too, is a page under them: it has Back.
 */
function isRootPage(pathname: string) {
  const roots: string[] = [...Object.values(feedPaths), inboxPath, directoryPaths.browse, reportQueuePath()];
  return roots.includes(pathname);
}

const accountIcons: Record<string, ComponentType<IconProps>> = {
  profile: UserRoundIcon,
  settings: SettingsIcon,
  security: ShieldCheckIcon,
  invites: UserPlusIcon,
  admin: ShieldIcon,
};

/**
 * The phone drawer (Mux's Sidebar.MobileTrigger): the site's brand beside Mux's close button (shell.css
 * sets it on the close row), the sidebar's navigation, then the account's pages
 * (or Sign in and Sign up for a visitor), with Sign out (or a visitor's light and dark switch) at its foot. It stays until the
 * bottom bar's You page holds the account and the site's pages. Keyed by its path and useDrawerKey, so a
 * navigation (a link tap in the drawer, Back or Forward) or a tap on a drawer link to the page shown closes it.
 */
function Drawer({ session, shell, pathname }: { session: SessionView | null; shell: ShellData; pathname: string }) {
  const { t } = useTranslate();
  const entry = (id: string, href: string, label: string, icon: ComponentType<IconProps>) => (
    <Sidebar.NavItem key={id} href={href} icon={icon} current={pathname === href}>
      {label}
    </Sidebar.NavItem>
  );
  const account = (
    <Sidebar.Section label={t('shell', 'account.menu')}>
      {session
        ? accountPages(session, t, { lists: true }).map(({ id, href, label }) => entry(id, href, label, accountIcons[id] ?? UserRoundIcon))
        : [
            entry('sign-in', '/auth/sign-in', t('shell', 'account.signIn'), LogInIcon),
            entry('sign-up', '/auth/sign-up', t('shell', 'account.signUp'), UserPlusIcon),
          ]}
    </Sidebar.Section>
  );
  return (
    <Sidebar.MobileTrigger>
      <Brand siteName={shell.siteName} pack={servedBrandPack(shell.brand)} className="pb-drawer-brand" />
      <Navigation session={session} shell={shell} pathname={pathname} extra={account} />
      <div className="pb-app__drawer-foot">
        {/* No room for the editor in the drawer: Edit sidebar opens the settings page. */}
        {session?.siteRole === 'admin' && (
          <ButtonLink href={adminPaths.sidebar} variant="neutral" size="sm">
            {t('sidebar', 'edit')}
          </ButtonLink>
        )}
        {/* A signed-in person chooses the scheme under Appearance on the Account settings tab. */}
        {session ? (
          <Button type="submit" form={signOutFormId} variant="neutral" size="sm">
            {t('shell', 'account.signOut')}
          </Button>
        ) : (
          <ThemeToggle />
        )}
      </div>
    </Sidebar.MobileTrigger>
  );
}

/**
 * The application frame (Commons): a full-width header (header.tsx) over the sidebar, flush to the
 * window's left edge, and the page beside it, centred in what the sidebar leaves: the centre column
 * under its sticky view header, and the right rail a route puts beside its <main> (rail.tsx). The sidebar
 * folds into Mux's icon rail; its fold is in the server render (side-state.ts). The right rail gives way
 * where the page is narrower than 62rem; below 860 px the header and the sidebar give way to the phone's
 * top bar (the view header, with the mark, the finder and the drawer's button) and its bottom bar of
 * five destinations. Each route renders its own <main>; the frame supplies the landmarks around it.
 *
 * With scripts off (`@media (scripting: none)`, shell.css) the menu, the popovers, the fold and the
 * drawer cannot open: the account's button becomes a link to the account list under the page
 * (AccountLinks), the light and dark switch (with its foot in the sidebar) and the edge toggle are hidden, and on phones the drawer's button gives way
 * to the sidebar itself, laid out under the page. A browser that does not know the media feature gets
 * the scripted layout.
 */
export function Shell({ children }: { children: ReactNode }) {
  const { session, shell, side, bannerDismissed } = root.useLoaderData();
  const { t } = useTranslate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // A route that renders its own view header says so (view-header.tsx), and its loading host renders one too, so
  // the default bar never shows while it loads; a page that failed shows the error page, under the default bar.
  const ownHeader = useRouterState({
    select: (state) => {
      // A not-found page is the root's, drawn under the default bar, though the deepest match (an unknown single
      // segment matches /$slug, which draws its own) stays pending.
      if (state.matches.some((match) => match._notFound)) return false;
      const last = state.matches.at(-1);
      return (last?.status === 'success' || last?.status === 'pending') && last.staticData.viewHeader === 'own';
    },
  });
  useFocusLostToPage(useRouterState({ select: (state) => state.resolvedLocation?.pathname }));
  const drawer = useDrawerKey();
  useTapAgainForTop(drawer.close);
  const fold = useSideFold(side);
  // An admin's sidebar can turn into its editor (sidebar-edit.tsx); folded, it shows the rail as ever.
  const admin = session?.siteRole === 'admin';
  const editing = useSidebarEditing();
  const inPlace = admin && editing && !fold.collapsed;
  const pack = servedBrandPack(shell.brand);
  // The banner, rechecked when a tab comes back after a while (site-look.ts).
  const look = useSiteLook(useMemo(() => ({ banner: shell.banner }), [shell.banner]));
  const parts = {
    brand: <Brand siteName={shell.siteName} pack={pack} className="pb-bar-brand" />,
    drawer: <Drawer key={`${pathname}#${drawer.key}`} session={session} shell={shell} pathname={pathname} />,
    banner: <ShellBanner banner={look.banner} cookieRevision={bannerDismissed} placement="view" />,
  };

  return (
    // Pictures: every row's name on the line of the community rows' names, beside their pictures.
    <Sidebar.Provider collapsed={fold.collapsed} onCollapsedChange={fold.setCollapsed} pictures>
      <FrameContext value={parts}>
        <div className="pb-app">
          <Link className="pb-skip pb-link-quiet" href="#pb-main">
            {t('shell', 'skip')}
          </Link>
          <TopHeader session={session} shell={shell} pack={pack} pathname={pathname} />
          <ShellBanner banner={look.banner} cookieRevision={bannerDismissed} placement="frame" />
          <div className="pb-app__side">
            <EdgeToggle
              className="pb-app__fold"
              collapsed={fold.collapsed}
              labels={{ name: t('shell', 'sidebar.label'), collapse: t('shell', 'side.collapse'), expand: t('shell', 'side.expand') }}
            />
            <Sidebar.Root className="pb-side" aria-label={t('shell', 'sidebar.label')}>
              {inPlace ? (
                <SidebarInlineEditor siteName={shell.siteName} />
              ) : (
                <Navigation session={session} shell={shell} pathname={pathname} foldable />
              )}
              {/* A visitor's light and dark switch, at the foot open or folded; a signed-in person chooses on Account settings. */}
              {!session && (
                <Sidebar.Footer className="pb-side__theme">
                  <ThemeToggle />
                </Sidebar.Footer>
              )}
              {admin && !inPlace && <EditSidebarFoot folded={fold.collapsed} />}
            </Sidebar.Root>
          </div>
          <div className="pb-app__page">
            <div id="pb-main" className="pb-frame" tabIndex={-1}>
              {!ownHeader && <DefaultViewHeader siteName={shell.siteName} root={isRootPage(pathname)} />}
              {children}
            </div>
          </div>
          <PhoneTabs session={session} shell={shell} pathname={pathname} />
          {session && <AccountLinks session={session} />}
        </div>
      </FrameContext>
    </Sidebar.Provider>
  );
}
