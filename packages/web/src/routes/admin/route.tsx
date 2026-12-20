import { createFileRoute, Outlet } from '@tanstack/react-router';
import { privateResponses } from '../../server/auth.ts';
import { useAreaPage } from '../../shell/area-page.ts';
import { useTranslate } from '../../i18n/use-translate.ts';
import { AdminFrame } from './-page.tsx';
import adminCss from './-admin.css?url';

// Every response under /admin is personal: never from a shared cache (server/auth.ts).
//
// The layout links the admin stylesheet for every page under it, and draws each page's frame (AdminFrame, -page.tsx):
// its <main>, its view header with the name the page's route gives (`staticData: areaPage(…)`, shell/area-page.ts),
// and the admin tabs beside it, which stay mounted from one page to the next. Each page draws only what goes beside
// the tabs, and still checks who may see it (signed out, not an admin, two-factor off); /admin itself lists the
// tabs (index.tsx).
export const Route = createFileRoute('/admin')({
  server: { middleware: [privateResponses] },
  head: () => ({ links: [{ rel: 'stylesheet', href: adminCss }] }),
  component: AdminLayout,
});

function AdminLayout() {
  const { t } = useTranslate();
  const page = useAreaPage();
  if (!page) return <Outlet />;
  const Rail = page.loaded ? page.rail : undefined;
  return (
    <>
      <AdminFrame title={page.title(t, page.params)} root={page.root} list={page.list} busy={page.busy}>
        <Outlet />
      </AdminFrame>
      {/* Beside the <main>, as the frame's grid wants a rail (shell/rail.tsx). */}
      {Rail && <Rail />}
    </>
  );
}
