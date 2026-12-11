import { unpublishPageAs } from '@feddit-core/core/pages/publish';
import { PageParams } from '@feddit-core/schema/api/admin-pages';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/pages/{slug}/{language}/unpublish',
  scope: 'admin:pages',
  summary: 'Take a page in one language off the site; its draft and revisions are kept.',
  params: PageParams,
  status: 204,
  handle: async ({ caller, params }) => {
    unwrap(await unpublishPageAs(caller.principal, { slug: params.slug, language: params.language }));
  },
});
