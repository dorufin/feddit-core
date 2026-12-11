import { Community } from '@feddit-core/schema/api/communities';
import { NsfwQuery } from '@feddit-core/schema/api/wire';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { defineOperation } from '../operation.ts';
import { readCommunity } from './_read-communities.ts';
import { nsfwOf, viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/communities/{id}',
  scope: 'read',
  summary:
    "A community as its page shows it: sidebar, rules, figures and flags (the post count is the page's). A flagged community only with nsfw=true and the account's 16+ declaration.",
  params: type({ '+': 'reject', id: Uuid }),
  query: NsfwQuery,
  response: Community,
  handle: async ({ params, query, caller }) => readCommunity(params.id, viewerOf(caller), nsfwOf(query)),
});
