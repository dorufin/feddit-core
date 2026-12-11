import { PostDetail } from '@feddit-core/schema/api/posts';
import { NsfwQuery } from '@feddit-core/schema/api/wire';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { defineOperation } from '../operation.ts';
import { postAnswer } from './_read-posts.ts';
import { viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/posts/{id}',
  scope: 'read',
  summary:
    "One post and its body, as the website shows it to a member who moderates nothing: a removed post without its content. A flagged post only with nsfw=true and the account's 16+ declaration.",
  params: type({ '+': 'reject', id: Uuid }),
  query: NsfwQuery,
  response: PostDetail,
  handle: ({ params, query, caller }) => postAnswer(params.id, query, viewerOf(caller)),
});
