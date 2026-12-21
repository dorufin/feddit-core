import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useRouter } from '@tanstack/react-router';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { openInRouter } from '../../../../shell/client-links.ts';
import { PageMenu } from '../../../-actions/page-menu.tsx';
import type { ProfileActionProps } from '../../../-actions/props.ts';
import type { ModForm } from '../../../modlog/-ui/mod-tools.tsx';
import { ProfileBlock } from '../../-ui/actions/block.tsx';
import { ProfileModerate } from '../../-ui/actions/moderate.tsx';
import { ProfileReport } from '../../-ui/actions/report.tsx';
import type { ProfileData } from '../-load.ts';

const settings = '/settings/account';

/** The header's More menu (PageMenu), with Settings on one's own page and a moderator's forms where the aside gives way. */
export function ProfileMenu({
  data,
  path,
  modForms,
  onOpen,
}: {
  data: ProfileData;
  path: string;
  modForms: readonly ModForm[];
  onOpen: (form: ModForm) => void;
}) {
  const { t } = useTranslate();
  const router = useRouter();
  return (
    <PageMenu
      kind="person"
      actor={data.person}
      path={path}
      list={t('profiles', 'actions.list')}
      blocked={data.blocked !== null}
      settings={data.badges.you ? { label: t('profiles', 'actions.settings'), run: () => openInRouter(router, settings) } : undefined}
      tools={modForms}
      onOpen={onOpen}
    />
  );
}

/**
 * The menu's choices as plain forms and links under the header, for a browser without scripts, with a moderator's
 * forms in place. Hidden whenever scripts run (profile.css) and gone once the page has hydrated.
 */
export function ProfileMenuFallback({ data, props }: { data: ProfileData; props: ProfileActionProps | null }) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  if (hydrated || !data.viewer) return null;
  return (
    <div className="prof-fallback">
      {data.badges.you && (
        <ButtonLink href={settings} variant="neutral">
          {t('profiles', 'actions.settings')}
        </ButtonLink>
      )}
      {props && (
        <>
          <ProfileReport {...props} />
          {data.blocked === null && <ProfileBlock {...props} />}
          <ProfileModerate {...props} />
        </>
      )}
    </div>
  );
}
