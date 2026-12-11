import { siteUnbanAs } from '@feddit-core/core/bans/service';
import { SiteBanParams, SiteUnbanQuery } from '@feddit-core/schema/api/admin-bans';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';

export const operation = defineOperation({
  method: 'DELETE',
  path: '/admin/bans/{person}',
  scope: 'admin:bans',
  summary: "Lift a person's site ban, with an optional reason.",
  params: SiteBanParams,
  query: SiteUnbanQuery,
  status: 204,
  handle: async ({ caller, params, query }) => {
    unwrap(await siteUnbanAs(caller.principal, params.person, { reason: query.reason?.trim() || null, public: query.public ?? false }));
  },
});
