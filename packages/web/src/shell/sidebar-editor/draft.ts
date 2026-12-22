import { topGroup, type SidebarAudience, type SidebarEntry, type SidebarLayout, type SidebarSection } from '@feddit-core/schema/sidebar';

// The sidebar editor's changes to a draft layout (schema sidebar.ts), each a new layout: a move one step up or down or
// to where it is dropped, an edit, a hide, an addition or a deletion. Pure, so the settings page and the sidebar's own
// editing (round 2) share them. A built-in row moves only within its group; an admin's link or divider moving past its
// group's edge goes into the group next to it; a section moves among the sections, after the top items.

export type Direction = 'up' | 'down';

type Group = { id: string; items: SidebarEntry[] };
/** The groups of rows in order: the top items, then each section's. */
export const groupsOf = (layout: SidebarLayout): Group[] => [{ id: topGroup, items: layout.top }, ...layout.sections];

export type Found =
  | { kind: 'entry'; entry: SidebarEntry; group: string; index: number; size: number }
  | { kind: 'section'; section: SidebarSection; index: number; size: number };

/** Where `id` is: a row in its group, or a section among the sections. */
export function find(layout: SidebarLayout, id: string): Found | null {
  const at = layout.sections.findIndex((section) => section.id === id);
  if (at >= 0) return { kind: 'section', section: layout.sections[at]!, index: at, size: layout.sections.length };
  for (const group of groupsOf(layout)) {
    const index = group.items.findIndex((entry) => entry.id === id);
    if (index >= 0) return { kind: 'entry', entry: group.items[index]!, group: group.id, index, size: group.items.length };
  }
  return null;
}

/** A copy to change in place: every group's list is its own. */
const copy = (layout: SidebarLayout): SidebarLayout => ({
  v: 1,
  top: [...layout.top],
  sections: layout.sections.map((section) => ({ ...section, items: [...section.items] })),
});

/** The group a section is in, for `movedTo`: it moves among the sections only. */
export const sectionsGroup = '';

/**
 * The layout with `id` taken out and put back at `index` of `group` (a section, with its rows, in `sectionsGroup`), as
 * a drop leaves it; null where it may not go: a built-in stays in its group, and sections hold rows only.
 */
export function movedTo(layout: SidebarLayout, id: string, group: string, index: number): SidebarLayout | null {
  const found = find(layout, id);
  if (!found) return null;
  const next = removed(layout, id);
  if (found.kind === 'section') {
    if (group !== sectionsGroup) return null;
    next.sections.splice(index, 0, found.section);
    return next;
  }
  const target = groupsOf(next).find((each) => each.id === group);
  if (!target || (found.entry.kind === 'builtin' && group !== found.group)) return null;
  target.items.splice(index, 0, found.entry);
  return next;
}

/** The layout with `id` one step `direction`, or null when it cannot go that way. */
export function moved(layout: SidebarLayout, id: string, direction: Direction): SidebarLayout | null {
  const found = find(layout, id);
  if (!found) return null;
  const step = direction === 'up' ? -1 : 1;
  const to = found.index + step;
  const within = to >= 0 && to < found.size;
  if (found.kind === 'section') return within ? movedTo(layout, id, sectionsGroup, to) : null;
  if (within) return movedTo(layout, id, found.group, to);
  // Past the group's edge: only an admin's row goes on, to the end of the group above or the start of the one below.
  const groups = groupsOf(layout);
  const neighbour = groups[groups.findIndex((group) => group.id === found.group) + step];
  return neighbour ? movedTo(layout, id, neighbour.id, direction === 'up' ? neighbour.items.length : 0) : null;
}

/** Whether `id` can move `direction` one step. */
export const canMove = (layout: SidebarLayout, id: string, direction: Direction): boolean => moved(layout, id, direction) !== null;

/** Drops the keys whose value is undefined, so an emptied field leaves no trace in what is saved. */
function defined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

/** The layout with the row `id` changed by `patch` (a field set to undefined is removed). */
export function editedEntry(layout: SidebarLayout, id: string, patch: Partial<SidebarEntry>): SidebarLayout {
  const next = copy(layout);
  for (const group of groupsOf(next)) {
    const index = group.items.findIndex((entry) => entry.id === id);
    if (index >= 0) group.items[index] = defined({ ...group.items[index]!, ...patch } as SidebarEntry);
  }
  return next;
}

/** The layout with the section `id` changed by `patch` (a field set to undefined is removed). */
export function editedSection(
  layout: SidebarLayout,
  id: string,
  patch: { label?: string; audience?: SidebarAudience; hidden?: boolean },
): SidebarLayout {
  const next = copy(layout);
  next.sections = next.sections.map((section) => (section.id === id ? defined({ ...section, ...patch } as SidebarSection) : section));
  return next;
}

/** The layout with the row `id` moved to the end of `group` (an item dialog's "Section"), if it is not there already. */
export function placed(layout: SidebarLayout, id: string, group: string): SidebarLayout {
  const found = find(layout, id);
  if (!found || found.kind !== 'entry' || found.group === group) return layout;
  const next = removed(layout, id);
  const target = groupsOf(next).find((each) => each.id === group);
  target?.items.push(found.entry);
  return next;
}

/** The layout without the row or section `id` (a section with its rows). */
export function removed(layout: SidebarLayout, id: string): SidebarLayout {
  const next = copy(layout);
  next.top = next.top.filter((entry) => entry.id !== id);
  next.sections = next.sections
    .filter((section) => section.id !== id)
    .map((section) => ({ ...section, items: section.items.filter((entry) => entry.id !== id) }));
  return next;
}

/** The layout with `entry` added at the end of `group`. */
export function added(layout: SidebarLayout, entry: SidebarEntry, group: string): SidebarLayout {
  const next = copy(layout);
  groupsOf(next)
    .find((each) => each.id === group)
    ?.items.push(entry);
  return next;
}

/** The layout with `section` added after the last section. */
export function addedSection(layout: SidebarLayout, section: SidebarSection): SidebarLayout {
  const next = copy(layout);
  next.sections.push(section);
  return next;
}

/** An id no row or section of `layout` has: one word, as sidebar-check.ts wants. */
export function freshId(layout: SidebarLayout, prefix: 'link' | 'section' | 'divider'): string {
  const taken = new Set(groupsOf(layout).flatMap((group) => [group.id, ...group.items.map((entry) => entry.id)]));
  for (;;) {
    const id = `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
    if (!taken.has(id)) return id;
  }
}

/** A row's or section's own fields, in a fixed order, for comparing two of them. */
const fields = (value: SidebarEntry | SidebarSection) => {
  const { items: _items, ...own } = value as SidebarSection;
  return JSON.stringify(own, Object.keys(own).sort());
};

/** The ids in `a` that stay in place against `b`: their longest common run, so a moved row counts once. */
function kept(a: readonly string[], b: readonly string[]): Set<string> {
  const lengths = Array.from({ length: a.length + 1 }, () => Array.from({ length: b.length + 1 }, () => 0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lengths[i]![j] = a[i] === b[j] ? lengths[i + 1]![j + 1]! + 1 : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!);
  const run = new Set<string>();
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) {
      run.add(a[i]!);
      i++;
      j++;
    } else if (lengths[i + 1]![j]! >= lengths[i]![j + 1]!) i++;
    else j++;
  }
  return run;
}

/**
 * How many rows and sections `draft` changes against `saved`: each one added, deleted, edited or moved counts once.
 * A move counts the row that moved, not every row it passed: the rows that keep their order are the longest run
 * the two have in common.
 */
export function changeCount(saved: SidebarLayout, draft: SidebarLayout): number {
  const index = (layout: SidebarLayout) => {
    const where = new Map<string, { group: string; fields: string }>();
    for (const group of groupsOf(layout)) for (const entry of group.items) where.set(entry.id, { group: group.id, fields: fields(entry) });
    for (const section of layout.sections) where.set(section.id, { group: sectionsGroup, fields: fields(section) });
    return where;
  };
  const before = index(saved);
  const after = index(draft);
  const changed = new Set<string>();
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(id);
    const is = after.get(id);
    if (!was || !is || was.group !== is.group || was.fields !== is.fields) changed.add(id);
  }
  const order = (layout: SidebarLayout) =>
    new Map<string, string[]>([
      [sectionsGroup, layout.sections.map((section) => section.id)],
      ...groupsOf(layout).map((group) => [group.id, group.items.map((entry) => entry.id)] as const),
    ]);
  const was = order(saved);
  for (const [group, ids] of order(draft)) {
    const staying = (list: readonly string[]) => list.filter((id) => !changed.has(id));
    const a = staying(was.get(group) ?? []);
    const b = staying(ids);
    const run = kept(a, b);
    for (const id of b) if (!run.has(id)) changed.add(id);
  }
  return changed.size;
}
