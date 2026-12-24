import { unpublishCustomPageAs } from '@feddit-core/core/custom-pages/write';
import { CustomPageParams } from '@feddit-core/schema/api/admin-custom-pages';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/custom-pages/{id}/unpublish',
  scope: 'admin:settings',
  summary: 'Take a custom page off the site; its draft is kept.',
  params: CustomPageParams,
  status: 204,
  handle: async ({ caller, params }) => {
    unwrap(await unpublishCustomPageAs(caller.principal, params.id));
  },
});
