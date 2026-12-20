import { createFileRoute, Outlet } from '@tanstack/react-router';
import { useTranslate } from '../../i18n/use-translate.ts';
import { privateResponses } from '../../server/auth.ts';
import { useAreaPage } from '../../shell/area-page.ts';
import { loadSettingsFrame } from './-frame.ts';
import { SettingsFrame } from './account/-nav.tsx';

// Every response under /settings is personal: never from a shared cache (server/auth.ts). /settings itself
// lists the settings tabs (index.tsx).
//
// The layout draws each page's frame (SettingsFrame, account/-nav.tsx): its <main>, its view header with the name
// the page's route gives (`staticData: areaPage(…)`, shell/area-page.ts), and the settings tabs beside it, which stay
// mounted from one page to the next. Each page draws only its sections, and still sends a signed-out visitor to
// sign in.
export const Route = createFileRoute('/settings')({
  loader: () => loadSettingsFrame(),
  server: { middleware: [privateResponses] },
  component: SettingsLayout,
});

function SettingsLayout() {
  const { t } = useTranslate();
  const { tokensTab, admin } = Route.useLoaderData();
  const page = useAreaPage();
  if (!page) return <Outlet />;
  return (
    <SettingsFrame admin={admin} tokensTab={tokensTab} title={page.title(t, page.params)} list={page.list} busy={page.busy}>
      <Outlet />
    </SettingsFrame>
  );
}
