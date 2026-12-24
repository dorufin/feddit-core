import { listCustomPages } from '@feddit-core/core/custom-pages/read';
import { localHandles } from '@feddit-core/core/identity/handles';
import { CustomPageList } from '@feddit-core/schema/api/admin-custom-pages';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { customPageSummary } from './_admin-custom-pages.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/admin/custom-pages',
  scope: 'admin:read',
  summary: "The site's custom pages by title, with where each stands, without their code.",
  response: CustomPageList,
  handle: async ({ caller }) => {
    const [listed, { host }] = await Promise.all([listCustomPages(caller.principal), localHandles()]);
    return { items: unwrap(listed).pages.map((page) => customPageSummary(page, host)) };
  },
});
