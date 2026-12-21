import type { useTranslate } from '../../../../i18n/use-translate.ts';
import { editCommunityPath, moderatorsPath, modlogPath, reportQueuePath } from '../../../../shell/paths.ts';
import type { CommunityActionProps } from '../../../-actions/props.ts';
import type { ModLink } from '../../../modlog/-ui/mod-tools.tsx';

type Translate = ReturnType<typeof useTranslate>['t'];

/**
 * A moderator's (or admin's) links for a community: its reports, its moderators and its settings (only a local
 * community's are changed here) and its modlog. Nothing for anyone else. The page draws them as the aside's Moderation panel
 * (modlog/-ui/mod-tools.tsx) and, where that gives way, in the header's More menu (community-menu.tsx).
 */
export function communityModLinks(t: Translate, { community, viewer }: CommunityActionProps): ModLink[] {
  if (!viewer.moderator) return [];
  return [
    { id: 'mod-reports', label: t('communities', 'mod.reports'), href: reportQueuePath(community.handle) },
    ...(community.local
      ? [
          { id: 'mod-moderators', label: t('communities', 'mod.moderators'), href: moderatorsPath(community.handle) },
          { id: 'mod-edit', label: t('communities', 'mod.edit'), href: editCommunityPath(community.handle) },
        ]
      : []),
    { id: 'mod-modlog', label: t('modlog', 'panel.modlog'), href: modlogPath(community.handle) },
  ];
}
