import { deletePostAs, restorePostAs } from '@feddit-core/core/posts/actions';
import { Uuid } from '@feddit-core/schema/ids';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { type } from 'arktype';
import { forbidden, formSession, principalOf, readForm, sameOrigin } from '../../../server/auth.ts';
import { alternateLinks, liveApId } from '../-alternate.ts';
import { communityRobots } from '../-robots.ts';
import { loadPost } from '../-load.ts';
import { answer, type Outcome } from '../-form.ts';
import { PostPage } from '../-ui/post-page.tsx';
import postCss from '../-ui/post.css?url';
import detailsCss from '../../c/-ui/details.css?url';
import gateCss from '../../c/-ui/gate.css?url';
import { gateTitle } from '../../c/-ui/gate.tsx';
import { PostPending } from '../../../shell/pending.tsx';
import { headTitle, ownTitle } from '../../../shell/title.ts';

// /post/<id>: one post, its actions and (lane D) its thread. The page is personal (the gate,
// a tombstone and the actions depend on who looks), so loadPost sets cache-control: no-store.
// The author's actions are plain form posts to this URL: 303 back to the page, or JSON once
// hydrated. Moderation is MODF's slot (-ui/actions/moderate.tsx), which posts elsewhere.

// ?removed=1 opens "Removed by moderators", ?edit=<id> the author's field in a comment's row, ?delete=<id> its question and
// ?reply=<id> the box to answer it
// (for a browser without JavaScript; the thread section reads them). ?also=1 draws where else its link is discussed in the page.
const Search = type({
  'error?': 'string',
  'removed?': 'unknown',
  'sort?': 'unknown',
  'after?': 'unknown',
  'edit?': 'unknown',
  'delete?': 'unknown',
  'reply?': 'unknown',
  'also?': 'unknown',
});
const Body = type({ intent: "'delete' | 'restore'" });

export const Route = createFileRoute('/post/$id/')({
  validateSearch: Search,
  // The thread's sort and page come from the address, so a reload of this route (a tab brought forward, a
  // reply posted) draws the page the reader is on. Not loaderDeps: a sort change keeps this match and its drafts.
  loader: async ({ params, location }) => {
    const search = Search(location.search);
    const { sort, after, also } = search instanceof type.errors ? {} : search;
    const data = await loadPost({
      // The router reads ?also=1 as the number 1.
      data: {
        id: params.id,
        ...(Number(also) === 1 && { also: true }),
        ...(typeof sort === 'string' && { sort }),
        ...(typeof after === 'string' && { after }),
      },
    });
    if (!data) throw notFound();
    return data;
  },
  head: (context) => {
    const { loaderData } = context;
    return {
      meta:
        loaderData?.kind === 'removed'
          ? [...headTitle(context, 'communities', 'removed.title'), { name: 'robots', content: 'noindex' }]
          : loaderData?.kind === 'gate'
            ? [...headTitle(context, 'communities', gateTitle(loaderData)), { name: 'robots', content: 'noindex' }]
            : [
                ...ownTitle(context, loaderData && `${loaderData.post.title} | !${loaderData.post.community.handle}`),
                ...communityRobots(loaderData?.community),
              ],
      links: [
        ...alternateLinks(loaderData?.kind === 'post' ? liveApId(loaderData.post) : null),
        { rel: 'stylesheet', href: detailsCss },
        { rel: 'stylesheet', href: postCss },
        { rel: 'stylesheet', href: gateCss },
      ],
    };
  },
  // Every state the page renders (the post, a tombstone, the NSFW gate) has its own view header (post-header.tsx).
  staticData: { viewHeader: 'own' },
  component: PostRoute,
  pendingComponent: PostPending,
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        if (!sameOrigin(request)) return forbidden();
        // The id goes into the Location header below: only a uuid does.
        if (!Uuid.allows(params.id)) return new Response(null, { status: 404 });
        const { session } = await formSession(request);
        const cookies = session?.setCookies ?? [];
        const back = `/post/${params.id}`;
        if (!session) return answer(request, cookies, { ok: false, reason: 'auth.required' }, back);
        const body = Body(await readForm(request));
        if (body instanceof type.errors) return answer(request, cookies, { ok: false, reason: 'target.not_found' }, back);
        const principal = principalOf(session.view);
        const outcome: Outcome = await {
          delete: () => deletePostAs(principal, params.id),
          restore: () => restorePostAs(principal, params.id),
        }[body.intent]();
        return answer(request, cookies, outcome, back);
      },
    },
  },
});

function PostRoute() {
  const data = Route.useLoaderData();
  const { error } = Route.useSearch();
  return <PostPage data={data} error={error} />;
}
