import { publicOrigin } from '@feddit-core/core/config';
import { sidebarCommunities } from '@feddit-core/core/feeds/shell';
import { unreadCount } from '@feddit-core/core/notifications/unread';
import { openReportCount } from '@feddit-core/core/reports/count';
import { customCodeOn, customCodeSet } from '@feddit-core/core/settings/custom-code';
import { readSetting } from '@feddit-core/core/settings/read';
import { readSidebarLayout } from '@feddit-core/core/settings/sidebar';
import { readSiteImages } from '@feddit-core/core/settings/site-images';
import { sidebarFor, type ShownSidebar } from '@feddit-core/schema/sidebar';
import type { SidebarIconName } from '@feddit-core/schema/sidebar-icons';
import { sidebarIconData } from '@feddit-core/ui/components/icons-sidebar-data.ts';
import type { SidebarGlyphData } from '@feddit-core/ui/components/sidebar-glyph';
import type { SessionView } from '@feddit-core/schema/session';
import type { SiteBanner } from '@feddit-core/schema/banner';
import { siteImagePath, type SiteImage, type SiteImages } from '@feddit-core/schema/site-images';
import type { SiteBrand } from '@feddit-core/schema/site-settings';
import type { ShellCommunity } from '@feddit-core/schema/views';
import { avatarInitial } from '@feddit-core/ui/components/avatar-initial.ts';
import { createMarkdownRenderer } from '../server/markdown.ts';
import { communityLabel } from './community-label.ts';
import { shippedSidebarIcons } from './sidebar-icons.ts';

/**
 * A community in the sidebar, with the initial its row draws (worked out here, on the server: avatar-initial.ts) and
 * where its picture loads from, null for none: this instance's own address or the signed media proxy's, never the
 * stored one (server/markdown.ts image()).
 */
export type SidebarCommunity = Omit<ShellCommunity, 'iconUrl'> & { initial: string; iconSrc: string | null };

/** One of the site's own pictures: its address on this site and its size in pixels. */
export type ShellImage = { src: string; width: number; height: number };
export type ShellImages = { logo: ShellImage | null; logoDark: ShellImage | null; favicon: ShellImage | null };

const shellImage = (image: SiteImage | null): ShellImage | null =>
  image && { src: siteImagePath(image.hash), width: image.width, height: image.height };

/** The shell data's pictures: nothing at all while no slot has one. */
export const shownImages = ({ logo, logo_dark, favicon }: SiteImages): Pick<ShellData, 'siteImages'> =>
  logo || logo_dark || favicon
    ? { siteImages: { logo: shellImage(logo), logoDark: shellImage(logo_dark), favicon: shellImage(favicon) } }
    : {};

/**
 * What the sidebar shows beyond its fixed links, and the viewer's avatar initial. The root loader fetches it once per
 * document (and again after `router.invalidate()`), so a page that changes it, such as a
 * subscribe button, invalidates the router.
 */
export interface ShellData {
  /** The instance's name (site setting site.name), else its host: the sidebar brand and the end of every page title. */
  siteName: string;
  /** Set while the site has no name of its own, so `siteName` is its host. */
  unnamed?: true;
  /** The site's own address (the host of PUBLIC_ORIGIN), whatever its name: every message's `{siteHost}` (i18n/use-translate.ts). */
  siteHost: string;
  /** The instance's brand pack (site setting site.brand), '' for none: its theme and colours, and with no pictures of the site's own its logo and icons (Feddit's without a pack). */
  brand: SiteBrand;
  /**
   * The site's own logo, dark logo and favicon (core settings/site-images.ts), each null for none: the browser caches
   * them for good by address. Absent while none is set, so such a site sends nothing for them.
   */
  siteImages?: ShellImages;
  /**
   * The site banner (site setting site.banner) while it is on, shown across the top of every page (banner.tsx);
   * null while it is off, so none of an unpublished draft reaches a page or its hydration data.
   */
  banner: SiteBanner | null;
  local: SidebarCommunity[];
  remote: SidebarCommunity[];
  /** The viewer's avatar initial, from their display name else their name ('' signed out): the account menu, the phone's You tab and the You page draw it. */
  initial: string;
  /** How many communities the viewer moderates; the Moderating feed link shows when above 0. */
  moderating: number;
  /** The viewer's unread notices for the Inbox buttons' dot and hidden words (lane E2), at most unreadCap; 0 when signed out. */
  unread: number;
  /** Open reports for the Moderation queue badge (lane REP); null when the viewer moderates nothing and is no admin, and then there is no link. */
  reportCount: number | null;
  /**
   * Present (true) only while an admin's custom code is set and sent (core settings/custom-code.ts): the client then
   * loads the whole document for a navigation that crosses into or out of the pages it applies to
   * (shell/custom-code-boundary.ts). Absent otherwise, so an instance without custom code sends nothing for it.
   */
  customCode?: true;
  /**
   * The sidebar as this viewer sees it, from the layout an admin saved (core settings/sidebar.ts): present only while
   * one is saved, so an instance with the default sidebar sends nothing for it and the shell draws the default
   * (shell/sidebar.tsx). Worked out here, so a hidden or staff-only link never reaches anyone else's page.
   */
  sidebar?: ShownSidebar;
  /**
   * Lucide's data for each icon `sidebar` uses beyond the built-ins' bundled ones (shell/sidebar-icons.ts), by name;
   * absent when it uses none. So a page brings only the icons its viewer's sidebar draws, never the whole set.
   */
  sidebarGlyphs?: Partial<Record<SidebarIconName, SidebarGlyphData>>;
}

/** The shell data's sidebar and the data for its icons. */
function shownWithGlyphs(sidebar: ShownSidebar): Pick<ShellData, 'sidebar' | 'sidebarGlyphs'> {
  const glyphs = glyphsOf(sidebar);
  return { sidebar, ...(glyphs && { sidebarGlyphs: glyphs }) };
}

/** The icons a shown sidebar draws that the shell does not bundle, with their data; undefined for none. */
function glyphsOf(sidebar: ShownSidebar): ShellData['sidebarGlyphs'] {
  const names = new Set<SidebarIconName>();
  for (const entry of [...sidebar.top, ...sidebar.sections.flatMap((section) => section.items)])
    if (entry.kind !== 'divider' && entry.icon && !shippedSidebarIcons[entry.icon]) names.add(entry.icon);
  return names.size > 0 ? Object.fromEntries([...names].map((name) => [name, sidebarIconData[name]])) : undefined;
}

/** The host of PUBLIC_ORIGIN, the name a site without one goes by. */
const host = () => URL.parse(publicOrigin() ?? '')?.host ?? '';

/**
 * Called from the root loader's server function (shell/root-data.ts), on the server only: a
 * plain function, because a server function called from inside another one is missing from
 * the production build's function table.
 *
 * A signed-in viewer gets the communities they follow (local and remote, pending follows
 * included), how many they moderate, their unread count and, for moderators and admins, the
 * open report count; a signed-out one (`session` null) the local communities. `session` is
 * the root loader's own view of the viewer.
 */
export async function loadShellData(session: SessionView | null): Promise<ShellData> {
  const viewerId = session?.actorId ?? null;
  const [name, brand, images, banner, layout, communities, unread, customCode] = await Promise.all([
    readSetting('site.name'),
    readSetting('site.brand'),
    readSiteImages(),
    readSetting('site.banner'),
    readSidebarLayout(),
    sidebarCommunities(viewerId),
    unreadCount(viewerId),
    customCodeOn() && customCodeSet(),
  ]);
  const staff = session !== null && (communities.moderating > 0 || session.siteRole === 'admin');
  const pictured = [...communities.local, ...communities.remote].some(({ iconUrl }) => iconUrl);
  const [reportCount, renderer] = await Promise.all([
    staff ? openReportCount({ actorId: session.actorId, siteRole: session.siteRole }) : null,
    pictured ? createMarkdownRenderer() : null,
  ]);
  // A pending follow's community was fetched, picture and all, before the follow was sent, so it shows the picture too.
  const withInitial = ({ iconUrl, ...community }: ShellCommunity): SidebarCommunity => ({
    ...community,
    initial: avatarInitial(communityLabel(community), ''),
    iconSrc: renderer?.image(iconUrl, { kind: 'actor', id: community.id, apId: community.apId }, { avatar: true }) ?? null,
  });
  return {
    siteName: name || host(),
    ...(!name && { unnamed: true as const }),
    siteHost: host(),
    brand,
    ...shownImages(images),
    banner: banner.enabled ? banner : null,
    ...communities,
    local: communities.local.map(withInitial),
    remote: communities.remote.map(withInitial),
    initial: session ? avatarInitial(session.displayName ?? session.name, '') : '',
    unread,
    reportCount,
    ...(customCode && { customCode: true as const }),
    ...(layout &&
      shownWithGlyphs(
        sidebarFor(layout, { signedIn: session !== null, staff: reportCount !== null, moderates: communities.moderating > 0 }),
      )),
  };
}
