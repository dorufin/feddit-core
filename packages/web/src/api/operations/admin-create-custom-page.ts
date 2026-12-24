import { saveCustomPageAs } from '@feddit-core/core/custom-pages/write';
import { CustomPageCreateBody, CustomPageDetail } from '@feddit-core/schema/api/admin-custom-pages';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { customPageBodyLimit, customPageDetail } from './_admin-custom-pages.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/custom-pages',
  scope: 'admin:settings',
  summary:
    'Make a custom page, as a draft nobody sees until it is published: at most 100 pages of 256 KB, each at an address the site does not use itself.',
  body: CustomPageCreateBody,
  bodyLimit: customPageBodyLimit,
  status: 201,
  response: CustomPageDetail,
  handle: async ({ caller, body }) => {
    const { id } = unwrap(await saveCustomPageAs(caller.principal, null, body));
    return customPageDetail(caller.principal, id);
  },
});
