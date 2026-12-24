import type { Uuid } from '@feddit-core/schema/ids';
import type { ModlogEntry } from '@feddit-core/schema/modlog';
import type { CustomCodeChange, Reader } from './-custom-code.ts';

/**
 * A custom page's publish, unpublish or deletion (core custom-pages/write.ts): its title and address, for everyone who
 * sees the row. Its code before and after goes to admins only, as custom code's does: in full on the one-entry view,
 * and a list says where to find it.
 */
export type CustomPageChange = { title: string; address: string; changes?: NonNullable<CustomCodeChange['changes']> };

/** The revisions whose code the row's reader is shown: an admin's, on one entry. */
export const revisionsShown = ({ details: { customPage } }: Pick<ModlogEntry, 'details'>, reader: Reader): Uuid[] =>
  customPage && reader.admin && reader.single ? [customPage.before, customPage.after].filter((id) => id !== null) : [];

/** The row's custom page as `reader` may see it, with the code of `revisionsShown`; undefined for any other row. */
export function customPageChange(
  { details: { customPage } }: Pick<ModlogEntry, 'details'>,
  reader: Reader,
  code: ReadonlyMap<Uuid, string>,
): CustomPageChange | undefined {
  if (!customPage) return undefined;
  const { title, address, before, after } = customPage;
  if (!reader.admin || (!before && !after)) return { title, address };
  if (!reader.single) return { title, address, changes: 'entry' };
  const of = (id: Uuid | null) => (id && code.get(id)) || '';
  return { title, address, changes: { before: of(before), after: of(after) } };
}
