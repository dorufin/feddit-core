import { parseDirectorySearch, resolveDirectoryQuery } from '@feddit-core/core/directory/input';
import { createFileRoute } from '@tanstack/react-router';
import { loadDirectory } from './-load.ts';
import { DirectoryListPending } from './-ui/directory-pending.tsx';
import directoryCss from './-ui/directory.css?url';
import { headTitle } from '../../shell/title.ts';

// /communities: every community this server knows, local and remote, as rows or cards (List or
// Cards, the browser's choice). Plain links and one GET search form, so it works before the page
// hydrates and without script. Finding a community on another server is /resolve. A top
// destination with its own view header (its name and the view choice).

export const Route = createFileRoute('/communities/')({
  staticData: { viewHeader: 'own' },
  validateSearch: (raw: Record<string, unknown>) => ({
    ...parseDirectorySearch(raw),
    // A refused join, from the form post of a browser without script.
    error: typeof raw.error === 'string' ? raw.error : undefined,
  }),
  loaderDeps: ({ search }) => resolveDirectoryQuery(search),
  loader: ({ deps }) => loadDirectory({ data: deps }),
  head: (context) => ({
    meta: headTitle(context, 'directory', 'directory.title'),
    links: [{ rel: 'stylesheet', href: directoryCss }],
  }),
  // The layout (route.tsx) draws the directory from this route's data; here only the list's loading host, which it
  // puts where the list goes while another scope, sort, search or page loads.
  component: () => null,
  pendingComponent: DirectoryListPending,
});
