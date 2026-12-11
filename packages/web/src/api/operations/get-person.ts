import { Person } from '@feddit-core/schema/api/people';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { defineOperation } from '../operation.ts';
import { personOf, profileById } from './_read-people.ts';
import { viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/people/{id}',
  scope: 'read',
  summary: 'A person as their profile shows them.',
  params: type({ '+': 'reject', id: Uuid }),
  response: Person,
  handle: async ({ params, caller }) => {
    const viewer = viewerOf(caller);
    return personOf(await profileById(params.id, viewer), viewer);
  },
});
