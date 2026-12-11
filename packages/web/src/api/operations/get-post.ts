import { readPost } from '@feddit-core/core/posts/read';
import { PostDetail } from '@feddit-core/schema/api/posts';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { postForViewer } from '../../routes/post/-withheld.ts';
import { defineOperation } from '../operation.ts';
import { refuse } from '../problem.ts';
import { present, readSite, viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/posts/{id}',
  scope: 'read',
  summary: 'One post and its body, as the website shows it to the account.',
  params: type({ '+': 'reject', id: Uuid }),
  response: PostDetail,
  handle: async ({ params, caller }) => {
    const viewer = viewerOf(caller);
    // Hide NSFW is a browser cookie, absent here: a flagged post stays behind its gate, as on a page with none set.
    const page = await readPost(params.id, viewer);
    if (!page || page.gate !== 'none') return refuse('target.not_found');
    const site = await readSite();
    const { view } = page;
    return present({
      ...site.post(postForViewer(page, viewer.actorId)),
      body: site.body(page.body, { kind: 'post', id: view.id, apId: view.apId }, view.id),
    });
  },
});
