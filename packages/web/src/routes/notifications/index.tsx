import { unreadCap } from '@feddit-core/core/notifications/view';
import { createFileRoute } from '@tanstack/react-router';
import { DEFAULT_LOCALE } from '../../i18n/negotiate.ts';
import { InboxListPending } from '../../shell/pending.tsx';
import { ownTitle, pageTitle, rootTitleData } from '../../shell/title.ts';
import { privateResponses } from '../../server/auth.ts';
import { handleInboxPost } from './-form.ts';
import { loadInbox } from './-load.ts';
import { parseInboxSearch } from './-search.ts';
import composerCss from '@feddit-core/ui/composer/composer.css?url';
import inboxCss from './-ui/inbox.css?url';
import { alwaysFresh } from '../../shell/kept-pages.ts';

// /notifications: the viewer's inbox (notifications-list). Signed out it answers 200 with a
// sign-in link and no data. The POST is the page's own form endpoint (-form.ts). Like /submit,
// the page carries the private-cache rule itself: the layout above it (route.tsx) loads nothing.
export const Route = createFileRoute('/notifications/')({
  validateSearch: parseInboxSearch,
  loaderDeps: ({ search }) => ({ filter: search.filter ?? ('all' as const), cursor: search.cursor }),
  // Always fresh (shell/kept-pages.ts): every arrival asks for the inbox as it is now.
  ...alwaysFresh,
  loader: ({ deps }) => loadInbox({ data: { filter: deps.filter, ...(deps.cursor ? { cursor: deps.cursor } : {}) } }),
  head: (context) => {
    const { matches, loaderData } = context;
    const all: readonly { routeId: string; loaderData?: unknown }[] = matches;
    const { locale, site } = rootTitleData(all.find((match) => match.routeId === '__root__')?.loaderData, DEFAULT_LOCALE);
    // "(3) Inbox · feddit.com": the unread count leads, as the badge does.
    const unread = loaderData?.signedIn ? loaderData.unread : 0;
    const count = unread >= unreadCap ? `${unreadCap - 1}+` : String(unread);
    return {
      meta: ownTitle(context, `${unread > 0 ? `(${count}) ` : ''}${pageTitle(locale, site, 'you.inbox')}`),
      links: [composerCss, inboxCss].map((href) => ({ rel: 'stylesheet', href })),
    };
  },
  // The inbox draws its own view header: its title with the unread count, and Mark all read.
  staticData: { viewHeader: 'own' },
  // The layout (route.tsx) draws the inbox from this route's data; here only the notices' loading host, which it
  // puts where the notices go while another filter or page loads.
  component: () => null,
  pendingComponent: InboxListPending,
  // The page is personal: never from a shared cache (server/auth.ts).
  server: { middleware: [privateResponses], handlers: { POST: ({ request }) => handleInboxPost(request) } },
});
