import { restoreCommunityAs } from '@feddit-core/core/communities/removal';
import { IdParams, ModAction } from '@feddit-core/schema/api/mod';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/communities/{id}/restore',
  scope: 'admin:communities',
  summary: 'Restore a removed community with everything in it. People who had joined it have to join again.',
  params: IdParams,
  response: ModAction,
  handle: async ({ caller, params }) => {
    const { modlogId } = unwrap(await restoreCommunityAs(caller.principal, params.id));
    return { modlogId };
  },
});
