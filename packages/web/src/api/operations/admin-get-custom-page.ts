import { CustomPageDetail, CustomPageParams } from '@feddit-core/schema/api/admin-custom-pages';
import { defineOperation } from '../operation.ts';
import { customPageDetail } from './_admin-custom-pages.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/admin/custom-pages/{id}',
  scope: 'admin:read',
  summary: "A custom page's draft with its code, and where the page stands.",
  params: CustomPageParams,
  response: CustomPageDetail,
  handle: async ({ caller, params }) => customPageDetail(caller.principal, params.id),
});
