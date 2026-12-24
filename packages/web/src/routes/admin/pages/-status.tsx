import type { CustomPageStatus } from '@feddit-core/schema/custom-pages';
import type { PageRow } from '@feddit-core/core/pages/read';
import { Badge } from '@feddit-core/ui/components/badge';
import { Text } from '@feddit-core/ui/components/text';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { useDate } from '../../auth/-ui/page.tsx';
import { rich } from '../../modlog/-ui/rich.tsx';

/** One language's status: Published with its date and editor, Unpublished changes, Draft or Not added. */
export function StatusCell({ row }: { row: PageRow }) {
  const { t } = useTranslate();
  const date = useDate();
  if (row.status === 'missing')
    return (
      <Text size="sm" color="muted">
        {t('admin', 'pages.status.missing')}
      </Text>
    );
  if (row.status === 'draft') return <StatusBadge status="draft" />;
  const published = row.published;
  return (
    <>
      {row.status === 'changed' && <StatusBadge status="changed" />}
      {published && (
        <Text size="sm">
          {published.by
            ? rich(t('admin', 'pages.status.published'), { date: date(published.at), name: published.by })
            : rich(t('admin', 'pages.status.publishedBy.none'), { date: date(published.at) })}
        </Text>
      )}
    </>
  );
}

/** Where a page stands, as a badge. */
export function StatusBadge({ status }: { status: CustomPageStatus }) {
  const { t } = useTranslate();
  if (status === 'draft') return <Badge tone="neutral">{t('admin', 'pages.status.draft')}</Badge>;
  if (status === 'changed') return <Badge tone="warning">{t('admin', 'pages.status.changed')}</Badge>;
  return <Badge tone="success">{t('admin', 'customPages.status.published')}</Badge>;
}

/** "Published 22 Nov 2026". */
export function PublishedOn({ at }: { at: string }) {
  const { t } = useTranslate();
  const date = useDate();
  return rich(t('admin', 'pages.status.publishedBy.none'), { date: date(at) });
}
