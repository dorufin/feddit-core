import { listCustomPages, type CustomPageRow } from '@feddit-core/core/custom-pages/read';
import { listPages, type PageRow } from '@feddit-core/core/pages/read';
import { seedShippedPages } from '@feddit-core/core/pages/save';
import { pageLanguages } from '@feddit-core/core/pages/slugs';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { PlusIcon } from '@feddit-core/ui/components/icons';
import { Input } from '@feddit-core/ui/components/input';
import { Notice } from '@feddit-core/ui/components/notice';
import { createFileRoute, getRouteApi, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { setResponseStatus } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { translatePlural } from '../../../i18n/translate.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { forbidden, formSession, pageSession, principalOf, readForm, sameOrigin } from '../../../server/auth.ts';
import { areaPage } from '../../../shell/area-page.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { PageSection } from '../../../shell/page-section.tsx';
import { SearchText } from '../../auth/-route.ts';
import { adminPending } from '../-pending.tsx';
import { AdminRow, AdminRows } from '../-rows.tsx';
import { accessOf } from '../settings/-access.ts';
import { adminHead } from '../settings/-head.ts';
import { AccessNotice } from '../settings/-ui.tsx';
import { shippedPages } from './-bundled.ts';
import { PublishedOn, StatusBadge } from './-status.tsx';

// /admin/pages (mock A, "two lists", 2026-12-24): the site's custom pages with New page, then the ten built-in ones, each
// a row with where it stands, View while it is live, and Edit. "Add the shipped drafts" adds the legal texts that ship
// with the app as drafts, never over a page that exists; it goes once every one of them is there.

const Search = type({ 'added?': SearchText, 'error?': SearchText, 'deleted?': SearchText });
const path = '/admin/pages';
const root = getRouteApi('__root__');

const loadPages = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await pageSession();
  if (!session) throw redirect({ to: '/auth/sign-in', search: { redirect: path } });
  const access = accessOf(session);
  // Signed in but not an admin with two-factor on: the denial copy, answered as a 403 (as the report queue does).
  if (access !== 'ok') {
    setResponseStatus(403);
    return { access } as const;
  }
  const principal = principalOf(session.view);
  const [listed, custom] = await Promise.all([listPages(principal), listCustomPages(principal)]);
  // Core checks admin standing again; a refusal here (two-factor turned off since) is the same denial.
  if (!listed.ok || !custom.ok) {
    setResponseStatus(403);
    return { access: 'not-admin' } as const;
  }
  const rows = listed.pages;
  // The shipped texts are English: the button is for a slug that has none yet.
  const canSeed = shippedPages.some(({ slug }) =>
    rows.some((row) => row.slug === slug && row.language === 'en' && row.status === 'missing'),
  );
  return { access, rows, canSeed, custom: custom.pages } as const;
});

export const Route = createFileRoute('/admin/pages/')({
  validateSearch: Search,
  loader: () => loadPages(),
  head: adminHead('pages.title'),
  staticData: areaPage({ title: (t) => t('admin', 'pages.title') }),
  pendingComponent: adminPending('list'),
  component: Pages,
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!sameOrigin(request)) return forbidden();
        const { session, reply } = await formSession(request);
        if (!session) return reply({ redirect: `/auth/sign-in?redirect=${encodeURIComponent(path)}` });
        const form = await readForm(request);
        if (form.intent !== 'seed') return reply({ redirect: `${path}?error=page.invalid` });
        const result = await seedShippedPages(principalOf(session.view), shippedPages);
        return reply({ redirect: result.ok ? `${path}?added=${result.added}` : `${path}?error=${result.reason}` });
      },
    },
  },
});

function Pages() {
  const { t, locale } = useTranslate();
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  useRouteHydrated();
  if (data.access !== 'ok') return <AccessNotice access={data.access} />;
  const { rows, canSeed, custom } = data;
  const added = search.added === undefined ? null : Number(search.added);
  return (
    <div className="adm-page pb-sections">
      {search.deleted && (
        <Notice role="status" tone="success">
          {t('admin', 'customPages.deleted', { page: search.deleted })}
        </Notice>
      )}
      {added !== null && Number.isInteger(added) && (
        <Notice role="status" tone="success">
          {added === 0 ? t('admin', 'pages.seeded.none') : translatePlural(locale, 'admin', 'pages.seeded', added)}
        </Notice>
      )}
      {search.error && (
        <Notice role="alert" tone="danger">
          {t('admin', 'pages.error.generic')}
        </Notice>
      )}
      <PageSection
        title={t('admin', 'customPages.title')}
        end={
          <ButtonLink href={`${path}/custom/new`} size="sm">
            <PlusIcon />
            {t('admin', 'customPages.new')}
          </ButtonLink>
        }
      >
        {custom.length === 0 ? (
          <EmptyState level={3} title={t('admin', 'customPages.empty')} />
        ) : (
          <AdminRows label={t('admin', 'customPages.title')}>
            {custom.map((page) => (
              <CustomRow key={page.id} page={page} />
            ))}
          </AdminRows>
        )}
      </PageSection>
      <PageSection
        title={t('admin', 'customPages.builtIn')}
        hint={canSeed && t('admin', 'pages.seed.hint')}
        end={
          canSeed && (
            <form method="post" action={path}>
              <Input.Input type="hidden" name="intent" value="seed" />
              <Button type="submit" variant="neutral" size="sm">
                {t('admin', 'pages.seed')}
              </Button>
            </form>
          )
        }
      >
        <AdminRows label={t('admin', 'customPages.builtIn')}>
          {rows.map((row) => (
            <BuiltInRow key={`${row.slug}/${row.language}`} row={row} />
          ))}
        </AdminRows>
      </PageSection>
    </div>
  );
}

/** View, while the page is live, then Edit: always there and always last, so it stands in one line down the list. */
function Actions({ title, view, edit }: { title: string; view: string | null; edit: string }) {
  const { t } = useTranslate();
  return (
    <>
      {view && (
        <ButtonLink href={view} variant="ghost" size="sm" aria-label={t('admin', 'customPages.view', { page: title })}>
          {t('admin', 'pages.view')}
        </ButtonLink>
      )}
      <ButtonLink href={edit} variant="neutral" size="sm" aria-label={t('admin', 'customPages.edit', { page: title })}>
        {t('admin', 'pages.edit')}
      </ButtonLink>
    </>
  );
}

function CustomRow({ page }: { page: CustomPageRow }) {
  const { t } = useTranslate();
  const { siteName } = root.useLoaderData({ select: ({ shell }) => shell });
  const { id, title, address, shown, status, published } = page;
  return (
    <AdminRow
      title={title}
      name={`/${address}`}
      status={status !== 'published' && <StatusBadge status={status} />}
      details={[
        t('admin', `customPages.shown.${shown}`, { site: siteName }),
        published && <PublishedOn key="published" at={published.at} />,
      ]}
      end={<Actions title={title} view={published && `/${published.address}`} edit={`${path}/custom/${id}`} />}
    />
  );
}

function BuiltInRow({ row }: { row: PageRow }) {
  const { t } = useTranslate();
  const { slug, language, status, published } = row;
  const title = t('admin', `pages.slug.${slug}`);
  return (
    <AdminRow
      title={title}
      name={`/${slug}`}
      status={(status === 'changed' || status === 'draft') && <StatusBadge status={status} />}
      details={[
        pageLanguages.length > 1 && t('admin', `pages.language.${language}`),
        published && <PublishedOn key="published" at={published.at} />,
        status === 'missing' && t('admin', 'pages.status.missing'),
      ]}
      end={<Actions title={title} view={published && `/${slug}`} edit={`${path}/${slug}/${language}`} />}
    />
  );
}
