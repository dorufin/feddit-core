import { pageAdminCommunities } from '@feddit-core/core/home/read';
import { localHandles } from '@feddit-core/core/identity/handles';
import { AdminCommunityList, AdminCommunityQuery } from '@feddit-core/schema/api/admin-home';
import { Id } from '@feddit-core/schema/api/wire';
import { type } from 'arktype';
import { decodeCursor, pageLimit, pageOf } from '../list.ts';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { adminCommunity } from './_admin-home.ts';
import { storableAt } from './_write-input.ts';

const Position = type({ members: '0 <= number.integer <= 2147483647', id: Id });

export const operation = defineOperation({
  method: 'GET',
  path: '/admin/communities',
  scope: 'admin:read',
  summary:
    'Every community this site knows, most members first, with whether it is on Home and whether the site has joined it. The first page also counts them.',
  query: AdminCommunityQuery,
  response: AdminCommunityList,
  handle: async ({ caller, query }) => {
    const limit = pageLimit(query);
    const after = decodeCursor(Position, query.cursor);
    const { q, show } = query;
    const { communities, counts } = unwrap(
      await pageAdminCommunities(caller.principal, { q: storableAt('query.q', q) ?? '', show: show ?? 'all', after, limit }),
    );
    const page = pageOf(communities, limit, ({ members, actor }) => ({ members, id: actor.id }));
    const { host } = await localHandles();
    return { items: page.items.map((row) => adminCommunity(row, host)), nextCursor: page.nextCursor, counts };
  },
});
