import { Community } from '@feddit-core/schema/api/communities';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { defineOperation } from '../operation.ts';
import { readCommunity } from './_read-communities.ts';
import { viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/communities/{id}',
  scope: 'read',
  summary: 'A community as its page shows it: sidebar, rules, figures and flags.',
  params: type({ '+': 'reject', id: Uuid }),
  response: Community,
  handle: async ({ params, caller }) => readCommunity(params.id, viewerOf(caller)),
});
