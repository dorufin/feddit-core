import { publishCustomPageAs } from '@feddit-core/core/custom-pages/write';
import { CustomPageDetail, CustomPageParams, CustomPagePublishBody } from '@feddit-core/schema/api/admin-custom-pages';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { customPageDetail } from './_admin-custom-pages.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/custom-pages/{id}/publish',
  scope: 'admin:settings',
  summary: "Put a custom page's draft live, its title, address, form and code together; an address it had before stops working.",
  params: CustomPageParams,
  body: CustomPagePublishBody,
  response: CustomPageDetail,
  handle: async ({ caller, params, body }) => {
    unwrap(await publishCustomPageAs(caller.principal, params.id, body.version));
    return customPageDetail(caller.principal, params.id);
  },
});
