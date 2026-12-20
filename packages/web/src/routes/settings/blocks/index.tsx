import { createFileRoute } from '@tanstack/react-router';
import { settingsHead } from '../-head.ts';
import { SettingsPending } from '../-pending.tsx';
import { loadBlocks } from './-load.ts';
import { handleBlocksPost } from './-post.ts';
import { parseBlocksSearch, type BlockTab } from './-tabs.ts';
import blocksCss from './-ui/blocks.css?url';
import { areaPage } from '../../../shell/area-page.ts';

// /settings/blocks (blocks-tabs): People, Communities and Instances as links with `?tab=`, so the
// page works without scripts. Lane E1's. The POST is also where every block slot posts.

export const Route = createFileRoute('/settings/blocks/')({
  validateSearch: parseBlocksSearch,
  loaderDeps: ({ search }) => ({ tab: search.tab ?? ('people' as BlockTab), just: search.just }),
  loader: ({ deps }) => loadBlocks({ data: { tab: deps.tab, ...(deps.just ? { just: deps.just } : {}) } }),
  head: () => ({ links: [...settingsHead().links, { rel: 'stylesheet', href: blocksCss }] }),
  staticData: areaPage({ title: (t) => t('blocks', 'title') }),
  // The layout (route.tsx) draws the page from this route's data; here only the loading host, which it puts in the
  // open tab's place while another tab loads.
  pendingComponent: SettingsPending,
  component: () => null,
  server: { handlers: { POST: ({ request }) => handleBlocksPost(request) } },
});
