import { listSiteBans } from '@feddit-core/core/bans/read';
import { localHandles } from '@feddit-core/core/identity/handles';
import { SiteBanList } from '@feddit-core/schema/api/admin-bans';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { siteBan } from './_admin-bans.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/admin/bans',
  scope: 'admin:read',
  summary: 'The site bans in force, newest first.',
  response: SiteBanList,
  handle: async ({ caller }) => {
    const [listed, { host }] = await Promise.all([listSiteBans(caller.principal), localHandles()]);
    return { items: unwrap(listed).bans.map((row) => siteBan(row, host)) };
  },
});
