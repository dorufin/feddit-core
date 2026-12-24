import type { PickerCommunity } from '../-types.ts';

/** Lowercase, accents, spaces and a leading "!" dropped: "HOME bak ing" finds "Home Baking". */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/^!/, '');

/**
 * The chooser's two groups, of the communities whose name or handle has `query` in it: the ones the person joined
 * (`joinedIds`, the sidebar's list from the root loader, local or remote), then the rest, each by name as the loader
 * orders them. The rest can hold a remote community: one the loader looked up because the form starts in it.
 */
export function pickerGroups(communities: readonly PickerCommunity[], joinedIds: ReadonlySet<string>, query = '') {
  const wanted = fold(query);
  const found = communities.filter(({ name, handle }) => fold(name).includes(wanted) || fold(handle).includes(wanted));
  return { joined: found.filter(({ id }) => joinedIds.has(id)), others: found.filter(({ id }) => !joinedIds.has(id)) };
}
