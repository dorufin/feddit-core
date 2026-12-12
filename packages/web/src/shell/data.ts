import { publicOrigin } from '@feddit-core/core/config';
import { sidebarCommunities } from '@feddit-core/core/feeds/shell';
import { unreadCount } from '@feddit-core/core/notifications/unread';
import { openReportCount } from '@feddit-core/core/reports/count';
import { customCodeOn, customCodeSet } from '@feddit-core/core/settings/custom-code';
import { readSetting } from '@feddit-core/core/settings/read';
import type { SessionView } from '@feddit-core/schema/session';
import type { SiteBanner } from '@feddit-core/schema/banner';
import type { SiteBrand, SiteWidth } from '@feddit-core/schema/site-settings';
import type { ShellCommunity } from '@feddit-core/schema/views';
import { avatarInitial } from '@feddit-core/ui/components/avatar-initial.ts';
import { communityLabel } from './community-label.ts';

/** A community in the sidebar, with the initial its row draws (worked out here, on the server: avatar-initial.ts). */
export type SidebarCommunity = ShellCommunity & { initial: string };

/**
 * What the sidebar shows beyond its fixed links, and the viewer's avatar initial. The root loader fetches it once per
 * document (and again after `router.invalidate()`), so a page that changes it, such as a
 * subscribe button, invalidates the router.
 */
export interface ShellData {
  /** The instance's name (site setting site.name), else its host: the sidebar brand and the end of every page title. */
  siteName: string;
  /** The instance's brand pack (site setting site.brand), '' for none: the root head links its sheet and icons, and the brand shows its mark. */
  brand: SiteBrand;
  /**
   * The site banner (site setting site.banner) while it is on, shown across the top of every page (banner.tsx);
   * null while it is off, so none of an unpublished draft reaches a page or its hydration data.
   */
  banner: SiteBanner | null;
  /** The centre column's width preset (site setting site.width), the frame's `data-width`. */
  width: SiteWidth;
  local: SidebarCommunity[];
  remote: SidebarCommunity[];
  /** The viewer's avatar initial, from their display name else their name ('' signed out): the account menu, the phone's You tab and the You page draw it. */
  initial: string;
  /** How many communities the viewer moderates; the Moderating feed link shows when above 0. */
  moderating: number;
  /** The viewer's unread notices for the Inbox badge (lane E2), at most unreadCap; 0 when signed out. */
  unread: number;
  /** Open reports for the Moderation queue badge (lane REP); null when the viewer moderates nothing and is no admin, and then there is no link. */
  reportCount: number | null;
  /**
   * Present (true) only while an admin's custom code is set and sent (core settings/custom-code.ts): the client then
   * loads the whole document for a navigation that crosses into or out of the pages it applies to
   * (shell/custom-code-boundary.ts). Absent otherwise, so an instance without custom code sends nothing for it.
   */
  customCode?: true;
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
  const [name, brand, banner, width, communities, unread, customCode] = await Promise.all([
    readSetting('site.name'),
    readSetting('site.brand'),
    readSetting('site.banner'),
    readSetting('site.width'),
    sidebarCommunities(viewerId),
    unreadCount(viewerId),
    customCodeOn() && customCodeSet(),
  ]);
  const staff = session !== null && (communities.moderating > 0 || session.siteRole === 'admin');
  const reportCount = staff ? await openReportCount({ actorId: session.actorId, siteRole: session.siteRole }) : null;
  const withInitial = (community: ShellCommunity): SidebarCommunity => ({
    ...community,
    initial: avatarInitial(communityLabel(community), ''),
  });
  return {
    siteName: name || host(),
    brand,
    banner: banner.enabled ? banner : null,
    width,
    ...communities,
    local: communities.local.map(withInitial),
    remote: communities.remote.map(withInitial),
    initial: session ? avatarInitial(session.displayName ?? session.name, '') : '',
    unread,
    reportCount,
    ...(customCode && { customCode: true as const }),
  };
}
