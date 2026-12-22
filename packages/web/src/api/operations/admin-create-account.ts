import { createAccountAs } from '@feddit-core/core/identity/create';
import { localHandles } from '@feddit-core/core/identity/handles';
import { AccountCreateBody } from '@feddit-core/schema/api/admin-registration';
import { PersonRef } from '@feddit-core/schema/api/refs';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/accounts',
  scope: 'admin:registration',
  summary: 'Create an account for someone, even while sign-up is off; they sign in with a code emailed to them.',
  body: AccountCreateBody,
  status: 201,
  response: PersonRef,
  handle: async ({ caller, body: { username, email, ageConfirmed } }) => {
    const { actorId } = unwrap(await createAccountAs(caller.principal, { name: username, email, ageConfirmed }));
    return { id: actorId, handle: (await localHandles()).handle(username).handle, local: true };
  },
});
