import { useLocation } from '@tanstack/react-router';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { ViewHeader } from '../../../shell/view-header.tsx';
import type { RemovedData } from '../../c/-removed.ts';
import { RemovedCommunity } from '../../c/-ui/removed.tsx';

/**
 * In place of a post's or a comment's page in a community a site admin removed: what the community's own page says,
 * under a bar without a title (the routes' own names the community and links to it, and the page's heading says the rest). Restored, this page shows again.
 */
export function RemovedPost({ data, error }: { data: RemovedData; error?: string | undefined }) {
  const { t } = useTranslate();
  const { pathname } = useLocation();
  return (
    <>
      <ViewHeader title={t('communities', 'removed.title')} quiet />
      <RemovedCommunity data={data} back={pathname} error={error} />
    </>
  );
}
