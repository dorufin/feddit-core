import { readCommunity } from '@feddit-core/core/communities/read';
import { leaveCommunityAs } from '@feddit-core/core/directory/follow';
import { TargetParams } from '@feddit-core/schema/api/account';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';

export const operation = defineOperation({
  method: 'DELETE',
  path: '/account/follows/{id}',
  scope: 'account:write',
  summary:
    'Leaves a community, or cancels a pending join; a remote community is told. Leaving one not joined changes nothing; a community that is not there is not found.',
  params: TargetParams,
  status: 204,
  handle: async ({ caller, params }) => {
    const left = await leaveCommunityAs(caller.principal, params.id);
    // As the directory's Leave (routes/communities/follow.ts): nothing to leave in a community that is there is done.
    if (!left.ok && left.reason === 'target.not_found' && (await readCommunity({ id: params.id }))) return;
    unwrap(left);
  },
});
