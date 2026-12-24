import { listCustomPages, readCustomPage } from '@feddit-core/core/custom-pages/read';
import { FormSkeleton } from '@feddit-core/ui/skeleton/skeletons';
import { createFileRoute, getRouteApi, notFound, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { setResponseStatus } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { useState, type ReactNode } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { pageSession, principalOf } from '../../../../server/auth.ts';
import { input } from '../../../../server/input.ts';
import sealedCss from '../../../../shell/custom-page/sealed-page.css?url';
import { useRouteHydrated } from '../../../../shell/hydration.ts';
import { alwaysFresh } from '../../../../shell/kept-pages.ts';
import { adminPaths } from '../../../../shell/paths.ts';
import { ownHeader, PageHeader } from '../../../../shell/view-header.tsx';
import { accessOf } from '../../settings/-access.ts';
import { adminHead } from '../../settings/-head.ts';
import settingsCss from '../../settings/-settings.css?url';
import { AccessNotice } from '../../settings/-ui.tsx';
import editorCss from './-editor.css?url';
import { CustomPageEditor } from './-editor.tsx';

// /admin/pages/custom/<id>, and /admin/pages/custom/new for a page that does not exist yet: the custom page editor
// (-editor.tsx). Side by side it needs the room of the admin tabs and of the empty rail, so it draws its own <main>
// rather than the admin frame's; All pages and the bar's way up lead out. Any other id is a 404.

const path = '/admin/pages/custom';

const loadEditor = createServerFn({ method: 'GET' })
  .validator(input(type({ id: 'string' })))
  .handler(async ({ data: { id } }) => {
    const session = await pageSession();
    if (!session) throw redirect({ to: '/auth/sign-in', search: { redirect: `${path}/${encodeURIComponent(id)}` } });
    const access = accessOf(session);
    if (access !== 'ok') {
      setResponseStatus(403);
      return { access } as const;
    }
    const principal = principalOf(session.view);
    const [listed, read] = await Promise.all([listCustomPages(principal), id === 'new' ? null : readCustomPage(principal, id)]);
    if (read && !read.ok && read.reason === 'target.not_found') return null;
    // Core checks admin standing again; a refusal here (two-factor turned off since) is the same denial.
    if (!listed.ok || (read && !read.ok)) {
      setResponseStatus(403);
      return { access: 'not-admin' } as const;
    }
    const { code = '', ...page } = read?.page ?? {};
    return {
      access,
      page: 'id' in page ? page : null,
      code,
      others: listed.pages
        .filter((other) => other.id !== id)
        .map(({ title, address, published }) => ({ title, addresses: published ? [address, published.address] : [address] })),
    } as const;
  });

export const Route = createFileRoute('/admin/pages/custom/$id')({
  loader: async ({ params }) => {
    const data = await loadEditor({ data: params });
    if (!data) throw notFound();
    return data;
  },
  // What is edited is what is stored now, not what a visit half a minute ago saw.
  ...alwaysFresh,
  head: (context) => ({
    ...adminHead('pages.title')(context),
    links: [settingsCss, sealedCss, editorCss].map((href) => ({ rel: 'stylesheet', href })),
  }),
  staticData: ownHeader,
  pendingComponent: Pending,
  component: EditorPage,
});

const root = getRouteApi('__root__');

function Wide({ title, busy, children }: { title: string; busy?: boolean; children: ReactNode }) {
  const { t } = useTranslate();
  return (
    <main className="adm-main cpe-wide" aria-busy={busy}>
      <PageHeader title={title} up={{ href: adminPaths.pages, name: t('admin', 'pages.title') }} />
      <div className="pb-page">{children}</div>
    </main>
  );
}

function Pending() {
  const { t } = useTranslate();
  return (
    <Wide title={t('admin', 'pages.title')} busy>
      <FormSkeleton label={t('shell', 'loading.page')} />
    </Wide>
  );
}

function EditorPage() {
  const { t } = useTranslate();
  const { shell } = root.useLoaderData();
  const data = Route.useLoaderData();
  const { id } = Route.useParams();
  // The page this editor made: its first save gives it an id and the editor that address, and the editor stays the same one.
  const [made, setMade] = useState<string | null>(null);
  useRouteHydrated();
  if (data.access !== 'ok')
    return (
      <Wide title={t('admin', 'pages.title')}>
        <AccessNotice access={data.access} />
      </Wide>
    );
  return (
    <Wide title={data.page?.title ?? t('admin', 'customPages.new')}>
      <CustomPageEditor
        key={id === made ? 'new' : id}
        page={data.page}
        code={data.page ? data.code : t('admin', 'customPages.starter', { site: shell.siteName })}
        others={data.others}
        site={{ name: shell.siteName, host: shell.siteHost, brand: shell.brand }}
        onMade={setMade}
      />
    </Wide>
  );
}
