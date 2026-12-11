import { readThread } from '@feddit-core/core/comments/read';
import { defaultThreadSort } from '@feddit-core/core/comments/sort';
import { readPost } from '@feddit-core/core/posts/read';
import { Comment, ThreadQuery } from '@feddit-core/schema/api/comments';
import { Page } from '@feddit-core/schema/api/wire';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { threadVisible } from '../../routes/post/-page-data.ts';
import { defineOperation } from '../operation.ts';
import { refuse } from '../problem.ts';
import { coreCursor, nextCursor, nsfwOf, readSite, viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/posts/{id}/comments',
  scope: 'read',
  summary:
    "A post's comment thread as its page reads it: a page of top-level comments with their first replies, depth first. Under a flagged post only with nsfw=true and the account's 16+ declaration.",
  params: type({ '+': 'reject', id: Uuid }),
  query: ThreadQuery,
  response: Page(Comment),
  handle: async ({ params, query, caller }) => {
    const viewer = viewerOf(caller);
    const page = await readPost(params.id, viewer, undefined, nsfwOf(query));
    // No thread where the page sends none: behind the gate, or under a post removed for this caller.
    if (!page || !threadVisible(page)) return refuse('target.not_found');
    const thread = await readThread(page.view.id, viewer, {
      sort: query.sort ?? defaultThreadSort,
      after: coreCursor(query.cursor) ?? null,
    });
    if (!thread) return refuse('target.not_found');
    const site = await readSite();
    return { items: thread.comments.map((comment) => site.comment(comment, page.moderator)), nextCursor: nextCursor(thread.next) };
  },
});
