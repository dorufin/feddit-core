import { saveCustomPageAs } from '@feddit-core/core/custom-pages/write';
import { CustomPageDetail, CustomPageParams, CustomPageSaveBody } from '@feddit-core/schema/api/admin-custom-pages';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { customPageBodyLimit, customPageDetail } from './_admin-custom-pages.ts';

export const operation = defineOperation({
  method: 'PUT',
  path: '/admin/custom-pages/{id}',
  scope: 'admin:settings',
  summary: "Save a custom page's whole draft; what visitors see stays as it is. Refused when the draft was saved since the version named.",
  params: CustomPageParams,
  body: CustomPageSaveBody,
  bodyLimit: customPageBodyLimit,
  response: CustomPageDetail,
  handle: async ({ caller, params, body: { version, ...draft } }) => {
    unwrap(await saveCustomPageAs(caller.principal, { id: params.id, version }, draft));
    return customPageDetail(caller.principal, params.id);
  },
});
