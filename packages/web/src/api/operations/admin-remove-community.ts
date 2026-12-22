import { removeCommunityAs } from '@feddit-core/core/communities/removal';
import { RemoveCommunityBody } from '@feddit-core/schema/api/community-removals';
import { IdParams, ModAction } from '@feddit-core/schema/api/mod';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { storableAt } from './_write-input.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/communities/{id}/remove',
  scope: 'admin:communities',
  summary:
    'Remove a community from this site, local or remote: its page, posts and comments close, every follow by someone here ends, and nothing more arrives from it. Nothing is deleted. The public modlog says that it was removed; only admins see the reason.',
  params: IdParams,
  body: RemoveCommunityBody,
  response: ModAction,
  handle: async ({ caller, params, body }) => {
    const { modlogId } = unwrap(
      await removeCommunityAs(caller.principal, params.id, { reason: storableAt('body.reason', body.reason) ?? null }),
    );
    return { modlogId };
  },
});
