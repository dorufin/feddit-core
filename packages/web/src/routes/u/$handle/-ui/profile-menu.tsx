import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { FeedRowActions } from '@feddit-core/ui/components/feed-row-actions';
import { neutraliseBidi } from '@feddit-core/ui/components/handle';
import { absoluteUrl, copyLink } from '@feddit-core/ui/components/share-link.ts';
import { useToast } from '@feddit-core/ui/components/toast';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { openInRouter } from '../../../../shell/client-links.ts';
import type { ProfileActionProps } from '../../../-actions/props.ts';
import { useReportBlock } from '../../../index/-feed/row-menu.ts';
import type { ModForm } from '../../../modlog/-ui/mod-tools.tsx';
import { ProfileBlock } from '../../-ui/actions/block.tsx';
import { ProfileModerate } from '../../-ui/actions/moderate.tsx';
import { ProfileReport } from '../../-ui/actions/report.tsx';
import type { ProfileData } from '../-load.ts';

const settings = '/settings/account';

/**
 * Whether the aside's Moderation panel is on the page now: CSS decides (shell.css's two queries, and profile.css's About
 * tab). Not when the browser cannot tell (checkVisibility is missing before Safari 17.4), so the menu has the tools too.
 */
const asideHasTools = () => document.querySelector('.mod-rail')?.checkVisibility?.() ?? false;

/**
 * The header's More menu, a feed row's (FeedRowActions): Copy link for everyone, Settings on one's own page, Report
 * and (unless they are blocked) Block for another person. A moderator's tools join it where the aside that holds them
 * gives way, decided as the menu opens. Copy link answers in a toast.
 */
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
  const toast = useToast();
  const hydrated = useHydrated();
  const { person } = data;
  const more = useReportBlock({ target: { kind: 'actor', id: person.id }, author: person, removed: false, deleted: false }, path);
  const [tools, setTools] = useState(false);
  const copy = async () => {
    const copied = (await copyLink(absoluteUrl(path))) === 'copied';
    toast.add(t('feeds', copied ? 'row.copied' : 'row.copyFailed'), { variant: copied ? 'success' : 'danger' });
  };
  return (
    <>
      <FeedRowActions
        size="md"
        labels={{
          more: t('feeds', 'row.more', { title: neutraliseBidi(person.displayName || person.name, '') }),
          list: t('profiles', 'actions.list'),
          copy: t('feeds', 'row.copy'),
        }}
        onCopy={() => void copy()}
        status=""
        disabled={!hydrated}
        settings={data.badges.you ? { label: t('profiles', 'actions.settings'), run: () => openInRouter(router, settings) } : undefined}
        report={more.report}
        block={data.blocked === null ? more.block : undefined}
        sections={
          tools
            ? [
                {
                  id: 'mod',
                  title: t('modlog', 'tools.menu'),
                  items: modForms.map((form) => ({ id: form.id, label: form.label, onAction: () => onOpen(form) })),
                },
              ]
            : []
        }
        onOpen={() => setTools(!asideHasTools())}
        busy={more.busy}
      />
      {more.dialog}
    </>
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
