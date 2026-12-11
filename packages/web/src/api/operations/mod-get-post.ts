import { PostDetail } from '@feddit-core/schema/api/posts';
import { NsfwQuery } from '@feddit-core/schema/api/wire';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { defineOperation } from '../operation.ts';
import { postAnswer } from './_read-posts.ts';
import { moderatorViewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/mod/posts/{id}',
  scope: 'mod:read',
  summary:
    "One post as GET /posts/{id} answers it, with a removed post's content where the caller moderates its community; anywhere else exactly the member view. A flagged post only with nsfw=true and the account's 16+ declaration.",
  params: type({ '+': 'reject', id: Uuid }),
  query: NsfwQuery,
  response: PostDetail,
  handle: ({ params, query, caller }) => postAnswer(params.id, query, moderatorViewerOf(caller)),
});
