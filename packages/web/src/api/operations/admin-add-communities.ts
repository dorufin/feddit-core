import { requestAddAs } from '@feddit-core/core/home/adds';
import { HomeAdd, HomeAddBody } from '@feddit-core/schema/api/admin-home';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { addNow } from './_admin-home.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/communities/add',
  scope: 'admin:communities',
  summary:
    "Add communities by address: each is looked up, joined by the site's account and put on Home, one at a time for each server, after this answers. Read the list again for how it goes.",
  body: HomeAddBody,
  status: 201,
  response: HomeAdd,
  handle: async ({ caller, body }) => addNow(caller.principal, unwrap(await requestAddAs(caller.principal, body.addresses)).addId),
});
