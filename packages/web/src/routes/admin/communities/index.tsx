import { createFileRoute } from '@tanstack/react-router';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { areaPage } from '../../../shell/area-page.ts';
import { alwaysFresh, pendingInPlace } from '../../../shell/kept-pages.ts';
import { headTitle } from '../../../shell/title.ts';
import communityCss from '../../c/-ui/community.css?url';
import { adminPending } from '../-pending.tsx';
import { AccessNotice } from '../settings/-ui.tsx';
import { loadCommunities } from './-load.ts';
import { handleCommunitiesPost } from './-post.ts';
import { Search, viewOf } from './-shared.ts';
import communitiesCss from './-ui/communities.css?url';
import { CommunitiesPage } from './-ui/page.tsx';

// /admin/communities: which communities Home shows, and every community this site knows. Its data is core's home/
// and communities/removal, as the admin API has it. The filter, the search and the page are the address; without
// scripts so are the add form (?add=1), the list being added (?job=) and a removal's confirm step (?remove=).
export const Route = createFileRoute('/admin/communities/')({
  validateSearch: Search,
  // What is open on the list is not a dep: opening it keeps this match, and the page as it is.
  loaderDeps: ({ search }) => viewOf(search),
  ...alwaysFresh,
  ...pendingInPlace,
  loader: ({ location }) => loadCommunities({ data: Search.assert(location.search) }),
  head: (context) => ({
    meta: headTitle(context, 'home', 'title'),
    // The removal's confirm step is the community page's.
    links: [communityCss, communitiesCss].map((href) => ({ rel: 'stylesheet', href })),
  }),
  staticData: areaPage({ title: (t) => t('home', 'title') }),
  pendingComponent: adminPending('list'),
  component: Communities,
  server: { handlers: { POST: ({ request }) => handleCommunitiesPost(request) } },
});

function Communities() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  useRouteHydrated();
  if (data.access !== 'ok') return <AccessNotice access={data.access} />;
  return <CommunitiesPage data={data} search={search} />;
}
