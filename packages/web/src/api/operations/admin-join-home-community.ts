import { joinAgainAs } from '@feddit-core/core/home/service';
import { AdminCommunity, AdminCommunityParams } from '@feddit-core/schema/api/admin-home';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { communityNow } from './_admin-home.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/home/communities/{id}/join',
  scope: 'admin:communities',
  summary:
    "Have the site's account ask to join a community on Home again: a new request goes out in place of the old one, and waits for the community's server. For one that was never answered, or whose posts stopped arriving.",
  params: AdminCommunityParams,
  response: AdminCommunity,
  handle: async ({ caller, params }) => {
    unwrap(await joinAgainAs(caller.principal, params.id));
    return communityNow(caller.principal, params.id);
  },
});
