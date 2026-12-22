import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { DEFAULT_LOCALE } from '../../../i18n/negotiate.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { FeedRowsPending } from '../../../shell/pending.tsx';
import { headTitle, ownTitle, rootTitleData } from '../../../shell/title.ts';
import { communityPath, directoryPaths } from '../../../shell/paths.ts';
import { atomLink } from '../../-atom/link.ts';
import { parseFeedSearch, resolveFeedSearch } from '../../index/-feed/search.ts';
import feedCss from '../../index/-feed/feed.css?url';
import { loadCommunityPage } from '../-load.ts';
import { communityPost } from '../-intents.ts';
import communityCss from '../-ui/community.css?url';
import detailsCss from '../-ui/details.css?url';
import { gateTitle } from '../-ui/gate.tsx';
import gateCss from '../-ui/gate.css?url';

// /c/<handle>: the community page, or in its place the NSFW gate or that a site admin removed it.
// `name` is a local community, `name@host` a remote one (communityPath). The page is personal (the gate, the join state and
// the tools depend on who looks), so the loader's server function sets cache-control: no-store.
// POST takes the form intents of c/-intents.ts (join, leave, declare, show and hide NSFW, a site
// admin's remove and restore).

// ?tab=about shows the charter in place of the posts where the page is too narrow for the rail; it
// reads nothing more, so it is not a loader dependency.
const Search = (raw: Parameters<typeof parseFeedSearch>[0] & { error?: unknown; tab?: unknown; remove?: unknown }) => ({
  ...parseFeedSearch(raw),
  error: typeof raw.error === 'string' ? raw.error : undefined,
  tab: raw.tab === 'about' ? ('about' as const) : undefined,
  // Without scripts, the link to the site admin's removal form (-ui/remove.tsx).
  remove: raw.remove === 1 ? (1 as const) : undefined,
});

export const Route = createFileRoute('/c/$handle/')({
  validateSearch: Search,
  loaderDeps: ({ search }) => resolveFeedSearch(search),
  loader: async ({ params, deps }) => {
    const data = await loadCommunityPage({
      data: { handle: params.handle, sort: deps.sort, period: deps.period, ...(deps.cursor ? { cursor: deps.cursor } : {}) },
    });
    if (data.kind === 'missing') throw notFound({ data });
    return data;
  },
  head: (context) => {
    const { loaderData, matches } = context;
    const { site } = rootTitleData(matches.find((match) => (match.routeId as string) === '__root__')?.loaderData, DEFAULT_LOCALE);
    // The match's status first: on a not-found the router keeps the loader data of the page shown
    // before (a client navigation, or this same page loaded again after the community was removed).
    const shown = context.match.status === 'notFound' ? undefined : loaderData;
    const robots = !shown || shown.kind !== 'page' || !shown.indexable ? [{ name: 'robots', content: 'noindex' }] : [];
    // Titled as the page shows: the community, its gate, or its own not-found page (which this
    // route renders itself, so it names it); a failure is left to the root.
    const title =
      shown?.kind === 'page'
        ? ownTitle(context, `${shown.title} · ${site}`)
        : shown?.kind === 'gate'
          ? headTitle(context, 'communities', gateTitle(shown))
          : shown?.kind === 'removed'
            ? headTitle(context, 'communities', 'removed.title')
            : headTitle(context, 'communities', 'page.notFound.title', { on: 'notFound' });
    // The Atom feed is what a signed-out visitor sees, so a community behind the NSFW gate has none.
    const atom =
      shown?.kind === 'page' && !shown.nsfw && !shown.nsfl ? [atomLink(`${shown.title} · ${site}`, communityPath(shown.actor))] : [];
    return {
      meta: [...title, ...robots],
      links: [
        { rel: 'stylesheet', href: feedCss },
        { rel: 'stylesheet', href: communityCss },
        { rel: 'stylesheet', href: detailsCss },
        { rel: 'stylesheet', href: gateCss },
        ...atom,
      ],
    };
  },
  // The layout (route.tsx) draws the page, or its gate, from this route's data; here only the posts' loading host,
  // which it puts where the posts go while another sort, period or batch loads.
  component: () => null,
  pendingComponent: FeedRowsPending,
  notFoundComponent: ({ data }) => <CommunityNotFound handle={(data as { handle: string }).handle} />,
  server: { handlers: { POST: ({ request, params }) => communityPost(request, params.handle) } },
});

/** Unknown or deleted. An unknown remote handle may just not be held here yet: /resolve can fetch it. */
function CommunityNotFound({ handle }: { handle: string }) {
  const { t } = useTranslate();
  useRouteHydrated();
  return (
    <main className="pb-page" data-state="not-found">
      <EmptyState
        level={1}
        title={t('communities', 'page.notFound.title')}
        action={
          handle.includes('@') ? (
            <ButtonLink href={`${directoryPaths.find}?${new URLSearchParams({ q: `!${handle}` })}`} variant="neutral" size="sm">
              {t('communities', 'page.notFound.resolve')}
            </ButtonLink>
          ) : undefined
        }
      >
        {t('communities', 'page.notFound.body')}
      </EmptyState>
    </main>
  );
}
