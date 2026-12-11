import { HandleQuery } from '@feddit-core/schema/api/communities';
import { Person } from '@feddit-core/schema/api/people';
import { defineOperation } from '../operation.ts';
import { personOf, profileOf } from './_read-people.ts';
import { viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/people/lookup',
  scope: 'read',
  summary: 'A person this server holds, by handle (name@host; a local one also by its bare name).',
  query: HandleQuery,
  response: Person,
  handle: async ({ query, caller }) => {
    const viewer = viewerOf(caller);
    return personOf(await profileOf(query.handle, viewer), viewer);
  },
});
