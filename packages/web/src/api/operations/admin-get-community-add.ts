import { AdminCommunityParams, HomeAdd } from '@feddit-core/schema/api/admin-home';
import { defineOperation } from '../operation.ts';
import { addNow } from './_admin-home.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/admin/communities/jobs/{id}',
  scope: 'admin:read',
  summary: 'A list of communities being added: how each address stands now. Kept for a week after the last one ends.',
  params: AdminCommunityParams,
  response: HomeAdd,
  handle: async ({ caller, params }) => addNow(caller.principal, params.id),
});
