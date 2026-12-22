import { createSiteAccountAs } from '@feddit-core/core/home/account';
import { localHandles } from '@feddit-core/core/identity/handles';
import { SiteAccount, SiteAccountBody } from '@feddit-core/schema/api/admin-home';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { personRef } from './_admin-refs.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/site-account',
  scope: 'admin:communities',
  summary: 'Make the account this site follows communities with. It has no login, there is one, and its name stays.',
  body: SiteAccountBody,
  status: 201,
  response: SiteAccount,
  handle: async ({ caller, body }) => {
    const { account } = unwrap(await createSiteAccountAs(caller.principal, body.name));
    return { account: personRef(account, (await localHandles()).host) };
  },
});
