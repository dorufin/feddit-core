import { Comment, ThreadQuery } from '@feddit-core/schema/api/comments';
import { Page } from '@feddit-core/schema/api/wire';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { defineOperation } from '../operation.ts';
import { threadAnswer } from './_read-posts.ts';
import { viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/posts/{id}/comments',
  scope: 'read',
  summary:
    "A post's comment thread as its page reads it for a member who moderates nothing: a page of top-level comments with their first replies, depth first. Under a flagged post only with nsfw=true and the account's 16+ declaration.",
  params: type({ '+': 'reject', id: Uuid }),
  query: ThreadQuery,
  response: Page(Comment),
  handle: async ({ params, query, caller }) => {
    const { items, nextCursor } = await threadAnswer(params.id, query, viewerOf(caller));
    return { items, nextCursor };
  },
});
