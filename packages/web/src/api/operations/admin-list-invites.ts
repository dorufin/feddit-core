import { listInvites } from '@feddit-core/core/registration/invites';
import { InviteList } from '@feddit-core/schema/api/admin-registration';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { invite } from './_admin-invites.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/admin/invites',
  scope: 'admin:read',
  summary: 'Every invite, newest first, with who used it. Codes are never listed.',
  response: InviteList,
  handle: async ({ caller }) => ({ items: unwrap(await listInvites(caller.principal)).invites.map(invite) }),
});
