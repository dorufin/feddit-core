import { takeOffHomeAs } from '@feddit-core/core/home/service';
import { AdminCommunity, AdminCommunityParams } from '@feddit-core/schema/api/admin-home';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { communityNow } from './_admin-home.ts';

export const operation = defineOperation({
  method: 'DELETE',
  path: '/admin/home/communities/{id}',
  scope: 'admin:communities',
  summary: 'Take a remote community off Home. It stays joined, so its posts still arrive and its page still shows them.',
  params: AdminCommunityParams,
  response: AdminCommunity,
  handle: async ({ caller, params }) => {
    unwrap(await takeOffHomeAs(caller.principal, params.id));
    return communityNow(caller.principal, params.id);
  },
});
