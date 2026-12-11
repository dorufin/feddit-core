import { CommentContext, ThreadQuery } from '@feddit-core/schema/api/comments';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { postForViewer } from '../../routes/post/-withheld.ts';
import { defineOperation } from '../operation.ts';
import { threadAnswer } from './_read-posts.ts';
import { viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/posts/{id}/comments/{commentId}',
  scope: 'read',
  summary:
    "One comment as its own page shows it to a member who moderates nothing: the post it is under, the comment, and a page of its replies. Under a flagged post only with nsfw=true and the account's 16+ declaration.",
  params: type({ '+': 'reject', id: Uuid, commentId: Uuid }),
  query: ThreadQuery,
  response: CommentContext,
  handle: async ({ params, query, caller }) => {
    const viewer = viewerOf(caller);
    const { page, site, items, nextCursor } = await threadAnswer(params.id, query, viewer, params.commentId);
    const { id, title, community } = postForViewer(page, viewer.actorId);
    return { post: { id, title, community: site.community(community) }, items, nextCursor };
  },
});
