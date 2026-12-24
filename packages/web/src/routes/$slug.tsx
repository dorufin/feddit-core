import { isPageSlug } from '@feddit-core/core/pages/slugs';
import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { PageSkeleton } from '@feddit-core/ui/skeleton/skeletons';
import { DEFAULT_LOCALE } from '../i18n/negotiate.ts';
import { useTranslate } from '../i18n/use-translate.ts';
import { fullCustomPage } from '../server/custom-page.ts';
import { loadDocument } from '../shell/custom-code-boundary.ts';
import { keepFirstPort } from '../shell/custom-page/first-port.ts';
import sealedCss from '../shell/custom-page/sealed-page.css?url';
import { headTitle, ownTitle, rootTitleData } from '../shell/title.ts';
import { CustomPage } from './-custom/custom-page.tsx';
import { loadCustomPage } from './-custom/load.ts';
import { LegalPage } from './-legal/legal-page.tsx';
import legalCss from './-legal/legal.css?url';
import { loadLegalPage } from './-legal/load.ts';
import { ownHeader, ViewHeader } from '../shell/view-header.tsx';

// /<slug>: the instance's own pages (terms, privacy, rules, about and the other legal texts), from the CMS pages the
// admin Pages tab publishes, and the custom pages it makes, each at an address of its own (core custom-pages/). A custom
// page shown alone in the window is not a page of the app's: the server answers its sealed document itself, and a
// client-side navigation to it loads the whole document. Any other single segment, and a page nobody has published, is
// the ordinary 404. Static routes (/all, /local, ...) match before this one.
export const Route = createFileRoute('/$slug')({
  server: {
    handlers: {
      GET: async ({ request, params, next }) => (isPageSlug(params.slug) ? null : await fullCustomPage(request, params.slug)) ?? next(),
    },
  },
  loader: async ({ params, location, preload }) => {
    if (isPageSlug(params.slug)) {
      const data = await loadLegalPage({ data: { slug: params.slug } });
      if (!data) throw notFound();
      return data;
    }
    const data = await loadCustomPage({ data: { address: params.slug } });
    if (!data) throw notFound();
    if (data.custom.shown === 'full' && typeof window !== 'undefined') {
      // A hover's preload stops here with nothing kept, so the press asks again and loads the document.
      if (preload) throw redirect({ href: location.publicHref, reloadDocument: true });
      await loadDocument(location);
    }
    return data;
  },
  head: (context) => {
    const { loaderData, matches } = context;
    const { site } = rootTitleData(matches.find((match) => (match.routeId as string) === '__root__')?.loaderData, DEFAULT_LOCALE);
    if (loaderData && 'custom' in loaderData) {
      const { title } = loaderData.custom;
      return {
        meta: [...ownTitle(context, `${title} · ${site}`), { property: 'og:title', content: title }],
        links: [{ rel: 'stylesheet', href: sealedCss }],
        scripts: [{ children: keepFirstPort }],
      };
    }
    // A published page by its own title; /about with none published is the instance's details,
    // titled as the sidebar link that leads there (its heading, "About <site>", already names the site).
    const title = loaderData?.page
      ? ownTitle(context, `${loaderData.page.title} · ${site}`)
      : loaderData?.about
        ? headTitle(context, 'shell', 'footer.about')
        : [];
    return { meta: title, links: [{ rel: 'stylesheet', href: legalCss }] };
  },
  staticData: ownHeader,
  pendingComponent: LegalPending,
  component: SitePage,
});

/** The page's loading host: its bar (the title comes with the page) and paragraphs, in the page's own column. */
function LegalPending() {
  const { t } = useTranslate();
  return (
    <main className="pb-page legal-page" aria-busy="true">
      <ViewHeader />
      <PageSkeleton label={t('shell', 'loading.page')} />
    </main>
  );
}

function SitePage() {
  const data = Route.useLoaderData();
  return 'custom' in data ? <CustomPage page={data.custom} /> : <LegalPage data={data} />;
}
