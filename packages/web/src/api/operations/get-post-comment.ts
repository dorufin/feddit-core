import { readThread } from '@feddit-core/core/comments/read';
import { defaultThreadSort } from '@feddit-core/core/comments/sort';
import { readPost } from '@feddit-core/core/posts/read';
import { CommentContext, ThreadQuery } from '@feddit-core/schema/api/comments';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { threadVisible } from '../../routes/post/-page-data.ts';
import { postForViewer } from '../../routes/post/-withheld.ts';
import { defineOperation } from '../operation.ts';
import { refuse } from '../problem.ts';
import { coreCursor, nextCursor, nsfwOf, readSite, viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/posts/{id}/comments/{commentId}',
  scope: 'read',
  summary:
    "One comment as its own page shows it: the post it is under, the comment, and a page of its replies. Under a flagged post only with nsfw=true and the account's 16+ declaration.",
  params: type({ '+': 'reject', id: Uuid, commentId: Uuid }),
  query: ThreadQuery,
  response: CommentContext,
  handle: async ({ params, query, caller }) => {
    const viewer = viewerOf(caller);
    const page = await readPost(params.id, viewer, undefined, nsfwOf(query));
    if (!page || !threadVisible(page)) return refuse('target.not_found');
    const thread = await readThread(page.view.id, viewer, {
      sort: query.sort ?? defaultThreadSort,
      after: coreCursor(query.cursor) ?? null,
      rootId: params.commentId,
    });
    if (!thread) return refuse('target.not_found');
    const site = await readSite();
    const { id, title, community } = postForViewer(page, viewer.actorId);
    return {
      post: { id, title, community: site.community(community) },
      items: thread.comments.map((comment) => site.comment(comment, page.moderator)),
      nextCursor: nextCursor(thread.next),
    };
  },
});
