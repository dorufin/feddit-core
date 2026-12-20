import { FormSkeleton, ListSkeleton } from '@feddit-core/ui/skeleton/skeletons';
import { useTranslate } from '../../i18n/use-translate.ts';

/**
 * An admin page's loading host (the route's pendingComponent): a form's fields or a table's rows stand in for the
 * page until the data comes. The admin layout keeps the frame around it, the page's name in the bar and the admin
 * tabs beside it, and marks its <main> busy meanwhile (route.tsx).
 */
export function adminPending(shape: 'form' | 'list') {
  return function AdminPending() {
    const { t } = useTranslate();
    const label = t('shell', 'loading.page');
    return <div className="adm-page">{shape === 'form' ? <FormSkeleton label={label} /> : <ListSkeleton label={label} />}</div>;
  };
}
