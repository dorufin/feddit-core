import { readCustomPage, type CustomPageRow } from '@feddit-core/core/custom-pages/read';
import { localHandles } from '@feddit-core/core/identity/handles';
import type { CustomPageDetail, CustomPageSummary } from '@feddit-core/schema/api/admin-custom-pages';
import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { unwrap } from '../problem.ts';
import { localHandle } from './_admin-refs.ts';

/** 256 KB of code as JSON, where a quote, a line break or a tab takes two characters and a control character six; core counts the code itself. */
export const customPageBodyLimit = 1024 * 1024;

export const customPageSummary = (page: CustomPageRow, host: string): typeof CustomPageSummary.infer => ({
  id: page.id,
  title: page.title,
  address: page.address,
  shown: page.shown,
  status: page.status,
  version: page.version,
  published: page.published && { ...page.published, by: localHandle(page.published.by, host) },
  edited: { at: page.edited.at, by: localHandle(page.edited.by, host) },
});

/** One page as it stands, with its draft's code; an id the site does not have is target.not_found. */
export async function customPageDetail(principal: ActingPrincipal, id: string): Promise<typeof CustomPageDetail.infer> {
  const [read, { host }] = await Promise.all([readCustomPage(principal, id), localHandles()]);
  const { page } = unwrap(read);
  return { ...customPageSummary(page, host), code: page.code };
}
