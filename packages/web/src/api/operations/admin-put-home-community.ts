import { putOnHomeAs } from '@feddit-core/core/home/service';
import { AdminCommunity, AdminCommunityParams } from '@feddit-core/schema/api/admin-home';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { communityNow } from './_admin-home.ts';

export const operation = defineOperation({
  method: 'PUT',
  path: '/admin/home/communities/{id}',
  scope: 'admin:communities',
  summary: "Put a remote community on Home; the site's account joins it, also when it is there already. The account must exist.",
  params: AdminCommunityParams,
  response: AdminCommunity,
  handle: async ({ caller, params }) => {
    unwrap(await putOnHomeAs(caller.principal, params.id));
    return communityNow(caller.principal, params.id);
  },
});
