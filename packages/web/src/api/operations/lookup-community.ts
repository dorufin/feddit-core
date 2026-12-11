import { Community, HandleQuery } from '@feddit-core/schema/api/communities';
import { defineOperation } from '../operation.ts';
import { communityIdOf, readCommunity } from './_read-communities.ts';
import { viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/communities/lookup',
  scope: 'read',
  summary: 'A community this server holds, by handle (name@host; a local one also by its bare name).',
  query: HandleQuery,
  response: Community,
  handle: async ({ query, caller }) => readCommunity(await communityIdOf(query.handle), viewerOf(caller)),
});
