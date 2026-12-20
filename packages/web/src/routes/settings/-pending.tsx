import { FormSkeleton } from '@feddit-core/ui/skeleton/skeletons';
import { useTranslate } from '../../i18n/use-translate.ts';

/**
 * A settings page's loading host (the route's pendingComponent): a form's fields stand in for its sections until the
 * data comes. The settings layout keeps the frame around it, the page's name in the bar and the settings tabs beside
 * it, and marks its <main> busy meanwhile (settings/route.tsx). Its own module, not the frame's (account/-nav.tsx):
 * the router keeps a pendingComponent in the entry chunk, which would then carry the frame's tabs to every page.
 */
export function SettingsPending() {
  const { t } = useTranslate();
  return <FormSkeleton label={t('shell', 'loading.page')} />;
}
