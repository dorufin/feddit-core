import { Link } from '@feddit-core/ui/components/link';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { modlogPath } from '../../../shell/paths.ts';
import type { CommunityActionProps, ContentActionProps, ProfileActionProps } from '../../-actions/props.ts';
import { contentModForms, ModPanels, profileModForms } from './mod-tools.tsx';
import { ModStyles } from './panels.tsx';

// What the four `moderate` slots draw (decisions, "Shared slots"), as forms in place (mod-tools.tsx's ModPanels).
// Each decides for itself whether it shows anything: only a moderator of the community or an admin sees a panel.

/**
 * Remove (or restore) a post or comment, and ban its author from the community. `fallback`: the page draws them
 * in its aside and menu with scripts, so these are for a browser without them.
 */
export function ContentModerate({
  kind,
  fallback,
  ...props
}: ContentActionProps & { kind: 'post' | 'comment'; fallback?: boolean | undefined }) {
  const { t } = useTranslate();
  return <ModPanels forms={contentModForms(t, kind, props)} testId={`${kind}-moderate`} fallback={fallback} />;
}

/**
 * A profile: ban the person from a community the viewer moderates, lift a ban (they pick one when there are
 * several), and, for an admin, ban from the whole instance. `fallback`: as ContentModerate's.
 */
export function ProfileModerateTools({ fallback, ...props }: ProfileActionProps & { fallback?: boolean | undefined }) {
  const { t } = useTranslate();
  return <ModPanels forms={profileModForms(t, props)} testId="profile-moderate" fallback={fallback} />;
}

/** The community page's Mod tools: the way into this community's modlog. */
export function CommunityModerateTools({ community, viewer }: CommunityActionProps) {
  const { t } = useTranslate();
  if (!viewer.moderator && !viewer.admin) return null;
  return (
    <div className="mod-slot" data-testid="community-moderate">
      <ModStyles />
      <Link href={modlogPath(community.handle)}>{t('modlog', 'panel.modlog')}</Link>
    </div>
  );
}
