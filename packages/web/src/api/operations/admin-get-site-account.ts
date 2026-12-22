import { readSiteAccount } from '@feddit-core/core/home/account';
import { localHandles } from '@feddit-core/core/identity/handles';
import { SiteAccount } from '@feddit-core/schema/api/admin-home';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { personRef } from './_admin-refs.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/admin/site-account',
  scope: 'admin:read',
  summary: 'The account this site follows communities with, or null while there is none.',
  response: SiteAccount,
  handle: async ({ caller }) => {
    const { account } = unwrap(await readSiteAccount(caller.principal));
    return { account: account && personRef(account, (await localHandles()).host) };
  },
});
