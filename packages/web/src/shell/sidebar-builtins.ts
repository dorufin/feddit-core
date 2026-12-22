import type { BuiltinItemId, BuiltinSectionId } from '@feddit-core/schema/sidebar';
import type { SidebarIconName } from '@feddit-core/schema/sidebar-icons';
import type { useTranslate } from '../i18n/use-translate.ts';
import { directoryPaths, feedPaths, instancesPath, reportQueuePath, savedPath, sitePaths } from './paths.ts';

// The sidebar's built-in rows and sections as shipped (schema sidebar.ts has their ids, places and rules): where each
// goes, its name in the reader's language and its icon. The sidebar draws them (sidebar.tsx), and so does the
// editor (sidebar-editor/), which shows the shipped name under a renamed one.

type Translate = ReturnType<typeof useTranslate>['t'];

/** A built-in row: its address (none for the communities list, which is a block of rows), name and icon. */
export type BuiltinRow = { href: string | null; label: string; icon: SidebarIconName | null };

export function builtinRow(t: Translate, id: BuiltinItemId): BuiltinRow {
  switch (id) {
    case 'home':
      return { href: feedPaths.home, label: t('shell', 'feed.home'), icon: 'house' };
    case 'subscribed':
      return { href: feedPaths.subscribed, label: t('shell', 'feed.subscribed'), icon: 'user-check' };
    case 'local':
      return { href: feedPaths.local, label: t('shell', 'feed.local'), icon: 'map-pin' };
    case 'moderating':
      return { href: feedPaths.moderating, label: t('shell', 'feed.moderating'), icon: 'shield' };
    case 'saved':
      return { href: savedPath, label: t('saves', 'nav'), icon: 'bookmark' };
    case 'queue':
      return { href: reportQueuePath(), label: t('shell', 'you.queue'), icon: 'clipboard-list' };
    case 'community-list':
      return { href: null, label: t('sidebar', 'builtin.communityList'), icon: null };
    case 'browse':
      return { href: directoryPaths.browse, label: t('shell', 'communities.browse'), icon: 'compass' };
    case 'about':
      return { href: sitePaths.about, label: t('shell', 'footer.about'), icon: 'info' };
    case 'rules':
      return { href: sitePaths.rules, label: t('shell', 'footer.conduct'), icon: 'heart-handshake' };
    case 'privacy':
      return { href: sitePaths.privacy, label: t('shell', 'footer.privacy'), icon: 'lock' };
    case 'terms':
      return { href: sitePaths.terms, label: t('shell', 'footer.terms'), icon: 'file-text' };
    case 'instances':
      return { href: instancesPath, label: t('facts', 'instances.nav'), icon: 'network' };
  }
}

/** A built-in section's name as shipped: the site section's is the site's name. */
export function builtinSectionLabel(t: Translate, id: BuiltinSectionId, siteName: string): string {
  switch (id) {
    case 'moderation':
      return t('shell', 'nav.moderation');
    case 'communities':
      return t('shell', 'nav.communities');
    case 'site':
      return siteName;
  }
}
