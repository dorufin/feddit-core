import { deleteCustomPageAs } from '@feddit-core/core/custom-pages/write';
import { CustomPageParams } from '@feddit-core/schema/api/admin-custom-pages';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';

export const operation = defineOperation({
  method: 'DELETE',
  path: '/admin/custom-pages/{id}',
  scope: 'admin:settings',
  summary: 'Delete a custom page and its draft, taking it off the site if it is live.',
  params: CustomPageParams,
  status: 204,
  handle: async ({ caller, params }) => {
    unwrap(await deleteCustomPageAs(caller.principal, params.id));
  },
});
