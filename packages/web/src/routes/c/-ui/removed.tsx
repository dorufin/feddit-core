import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { BidiText } from '@feddit-core/ui/components/handle';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { Time } from '@feddit-core/ui/components/time';
import { useRouter } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { communityPath, directoryPaths } from '../../../shell/paths.ts';
import { rich } from '../../modlog/-ui/rich.tsx';
import { removalErrorKey } from '../-errors.ts';
import type { RemovedData } from '../-removed.ts';
import { focusSoon, postForm } from './removal-post.ts';

/**
 * In place of the page of a community a site admin removed, and of its posts and comments: that it was
 * removed, with no name and no way to it. A site admin also reads who removed what, when and why, and can
 * restore it: a plain form to the community's page (c/-intents.ts), sent by fetch once hydrated. `back` is
 * the page it stands in for, which then shows again.
 */
export function RemovedCommunity({ data, back, error }: { data: RemovedData; back: string; error?: string | undefined }) {
  const { t, locale } = useTranslate();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(error);
  useRouteHydrated();
  const { details } = data;
  const restore = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    const answer = await postForm(event.currentTarget);
    if (answer.ok) {
      await router.invalidate();
      focusSoon('.cm-actions .pb-save-trigger');
    } else setRefused(answer.error);
    setBusy(false);
  };
  return (
    <main className="pb-page" data-state="removed">
      {refused && (
        <Notice tone="danger" role="alert" className="cm-notice">
          {t('communities', removalErrorKey(refused))}
        </Notice>
      )}
      <EmptyState
        level={1}
        title={t('communities', 'removed.title')}
        action={
          details ? (
            <form method="post" action={communityPath(details.community)} aria-busy={busy} onSubmit={(event) => void restore(event)}>
              <input type="hidden" name="intent" value="restore" />
              <input type="hidden" name="redirect" value={back} />
              <Button type="submit" size="sm" variant="neutral" pending={busy} data-act="restore">
                {t('communities', 'removed.restore')}
              </Button>
            </form>
          ) : (
            <ButtonLink size="sm" variant="neutral" href={directoryPaths.browse}>
              {t('communities', 'removed.browse')}
            </ButtonLink>
          )
        }
      >
        {details ? (
          <span className="cm-removed">
            {rich(t('communities', details.by ? 'removed.by' : 'removed.on'), {
              community: <BidiText text={`!${details.address}`} />,
              admin: <BidiText text={`@${details.by}`} />,
              date: <Time iso={details.at} locale={locale} format="date" />,
            })}
            {details.reason && (
              <Text color="muted" className="cm-removed__reason">
                {t('communities', 'removed.reason', { reason: details.reason })}
              </Text>
            )}
          </span>
        ) : (
          t('communities', 'removed.body')
        )}
      </EmptyState>
    </main>
  );
}
