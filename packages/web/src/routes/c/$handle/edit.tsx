import composerCss from '@feddit-core/ui/composer/composer.css?url';
import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { type } from 'arktype';
import { privateResponses } from '../../../server/auth.ts';
import { editCommunityPath } from '../../../shell/paths.ts';
import { loadEditCommunity } from '../-form-load.ts';
import { postCommunityForm } from '../-form-post.ts';
import { FormPage } from '../-ui/form-page.tsx';
import communityCss from '../-ui/community.css?url';
import { headTitle } from '../../../shell/title.ts';
import { ownHeader } from '../../../shell/view-header.tsx';

// /c/<handle>/edit: the community form for its owner, a moderator or a site admin; local
// communities only. Personal, so never cached.

const Search = type({ 'error?': 'string' });

export const Route = createFileRoute('/c/$handle/edit')({
  validateSearch: Search,
  loader: async ({ params }) => {
    const data = await loadEditCommunity({ data: { handle: params.handle } });
    if (data.status === 'missing') throw notFound();
    if (data.status === 'signed-out') throw redirect({ to: '/auth/sign-in', search: { redirect: editCommunityPath(params.handle) } });
    return { data };
  },
  staticData: ownHeader,
  head: (context) => ({
    meta: [...headTitle(context, 'communities', 'form.title.edit'), { name: 'robots', content: 'noindex' }],
    links: [composerCss, communityCss].map((href) => ({ rel: 'stylesheet', href })),
  }),
  component: EditCommunity,
  server: {
    middleware: [privateResponses],
    handlers: { POST: ({ request, params }) => postCommunityForm(request, { creating: false, handle: params.handle }) },
  },
});

function EditCommunity() {
  const { data } = Route.useLoaderData();
  const { error } = Route.useSearch();
  const { handle } = Route.useParams();
  return <FormPage data={data} error={error} back={handle} />;
}
