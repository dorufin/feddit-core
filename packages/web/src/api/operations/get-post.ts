import { readPost } from '@feddit-core/core/posts/read';
import { PostDetail } from '@feddit-core/schema/api/posts';
import { NsfwQuery } from '@feddit-core/schema/api/wire';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { postForViewer } from '../../routes/post/-withheld.ts';
import { defineOperation } from '../operation.ts';
import { refuse } from '../problem.ts';
import { nsfwOf, present, readSite, viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/posts/{id}',
  scope: 'read',
  summary:
    "One post and its body, as the website shows it to the account. A flagged post only with nsfw=true and the account's 16+ declaration.",
  params: type({ '+': 'reject', id: Uuid }),
  query: NsfwQuery,
  response: PostDetail,
  handle: async ({ params, query, caller }) => {
    const viewer = viewerOf(caller);
    // A flagged post behind its gate for this account and choice is not found, as a list leaves it out.
    const page = await readPost(params.id, viewer, undefined, nsfwOf(query));
    if (!page || page.gate !== 'none') return refuse('target.not_found');
    const site = await readSite();
    const { view } = page;
    return present({
      ...site.post(postForViewer(page, viewer.actorId)),
      body: site.body(page.body, { kind: 'post', id: view.id, apId: view.apId }, view.id),
    });
  },
});
