import type { SidebarIconName } from './sidebar-icons.ts';

// The sidebar's layout (admin Sidebar tab): the order of its items and sections, which are hidden, the built-ins'
// own labels and icons, and an admin's links, sections and dividers. Stored as one site_settings row outside the
// settings contract (core settings/sidebar.ts); no row is today's sidebar, `defaultSidebarLayout`. Pure and free of
// any validator, since the shell draws the sidebar from it on every page; sidebar-check.ts checks a layout on save.
//
// A built-in keeps its own place and rule: the feeds stay in the top items, the queue in Moderation, the
// communities list and Browse in Communities, the site's pages in the site section, and each shows only to whom it
// always did (Saved to the signed-in, the queue to staff). An admin may hide any built-in and rename it, with one
// label for every language; an unrenamed built-in keeps its translations. Sections, built-in or not, move among
// sections; the top items always come first.

/** Who sees an admin's link or section: everyone, signed-in readers, or staff (moderators and admins). */
export const sidebarAudiences = ['everyone', 'signed-in', 'staff'] as const;
export type SidebarAudience = (typeof sidebarAudiences)[number];

export const builtinSectionIds = ['moderation', 'communities', 'site'] as const;
export type BuiltinSectionId = (typeof builtinSectionIds)[number];

/** The top items, which are no section and always come first. */
export const topGroup = 'top';
export type SidebarGroupId = typeof topGroup | string;

/** Each built-in item and the group it stays in, in the default order. */
export const builtinItemGroups = {
  home: topGroup,
  subscribed: topGroup,
  local: topGroup,
  moderating: topGroup,
  saved: topGroup,
  queue: 'moderation',
  'community-list': 'communities',
  browse: 'communities',
  about: 'site',
  rules: 'site',
  privacy: 'site',
  terms: 'site',
  instances: 'site',
} as const satisfies Record<string, typeof topGroup | BuiltinSectionId>;
export type BuiltinItemId = keyof typeof builtinItemGroups;
export const builtinItemIds = Object.keys(builtinItemGroups) as BuiltinItemId[];

const builtinIds: ReadonlySet<string> = new Set([...builtinItemIds, ...builtinSectionIds, topGroup]);
/** Whether `id` is taken by a built-in item, a built-in section or the top items. */
export const isBuiltinId = (id: string): boolean => builtinIds.has(id);
export const isBuiltinItemId = (id: string): id is BuiltinItemId => id in builtinItemGroups;
export const isBuiltinSectionId = (id: string): id is BuiltinSectionId => (builtinSectionIds as readonly string[]).includes(id);

/**
 * A row. A built-in's `label` replaces its translated name and `icon` its own (null: none, so the rail shows the
 * label's first letter); without either it is as shipped. A link's address is a path on this site or an https
 * address; with `newTab` it opens in a new tab.
 */
export type SidebarEntry =
  | { kind: 'builtin'; id: BuiltinItemId; label?: string; icon?: SidebarIconName | null; hidden?: boolean }
  | {
      kind: 'link';
      id: string;
      label: string;
      href: string;
      icon?: SidebarIconName;
      newTab?: boolean;
      audience?: SidebarAudience;
      hidden?: boolean;
    }
  | { kind: 'divider'; id: string; hidden?: boolean };

/** A section: a built-in one (its `label` replaces its name: the site section's is the site's name) or an admin's. */
export type SidebarSection =
  | { kind: 'builtin'; id: BuiltinSectionId; label?: string; hidden?: boolean; items: SidebarEntry[] }
  | { kind: 'custom'; id: string; label: string; audience?: SidebarAudience; hidden?: boolean; items: SidebarEntry[] };

export type SidebarLayout = { v: 1; top: SidebarEntry[]; sections: SidebarSection[] };

const builtinEntry = (id: BuiltinItemId): SidebarEntry => ({ kind: 'builtin', id });
const itemsOf = (group: string) => builtinItemIds.filter((id) => builtinItemGroups[id] === group).map(builtinEntry);

/** Today's sidebar, as shipped. */
export const defaultSidebarLayout: SidebarLayout = {
  v: 1,
  top: itemsOf(topGroup),
  sections: builtinSectionIds.map((id) => ({ kind: 'builtin', id, items: itemsOf(id) })),
};

/** Where `id` is in the default layout's group, for placing a built-in missing from a stored layout. */
const defaultOrder = (id: BuiltinItemId) => builtinItemIds.indexOf(id);

/**
 * A stored layout with every built-in in it, in its own group: a built-in this code has and the layout lacks (one
 * added since it was saved) goes in after the built-in that comes before it by default, else first; a built-in
 * section, after the one before it by default, else first. Built-ins it does not know, a built-in outside its group
 * and a repeated id are dropped. Null is the default layout.
 */
export function mergeSidebarLayout(stored: SidebarLayout | null): SidebarLayout {
  if (!stored) return defaultSidebarLayout;
  const seen = new Set<string>();
  const keep = (group: string) => (entry: SidebarEntry) => {
    if (seen.has(entry.id)) return false;
    if (entry.kind === 'builtin' && (!isBuiltinItemId(entry.id) || builtinItemGroups[entry.id] !== group)) return false;
    seen.add(entry.id);
    return true;
  };
  const sections = stored.sections.filter((section) => {
    if (seen.has(section.id) || section.id === topGroup) return false;
    if (section.kind === 'builtin' ? !isBuiltinSectionId(section.id) : isBuiltinId(section.id)) return false;
    seen.add(section.id);
    return true;
  });
  const top = stored.top.filter(keep(topGroup));
  const groups = new Map<string, SidebarEntry[]>([[topGroup, top]]);
  const placed = sections.map((section) => {
    const items = section.items.filter(keep(section.kind === 'builtin' ? section.id : ''));
    groups.set(section.id, items);
    return { ...section, items };
  });
  for (const id of builtinSectionIds) {
    if (seen.has(id)) continue;
    const before = builtinSectionIds.slice(0, builtinSectionIds.indexOf(id)).findLast((other) => seen.has(other));
    const items: SidebarEntry[] = [];
    groups.set(id, items);
    placed.splice(before ? placed.findIndex((section) => section.id === before) + 1 : 0, 0, { kind: 'builtin', id, items });
    seen.add(id);
  }
  for (const id of builtinItemIds) {
    if (seen.has(id)) continue;
    const items = groups.get(builtinItemGroups[id]);
    if (!items) continue;
    const before = items.findLastIndex((entry) => entry.kind === 'builtin' && defaultOrder(entry.id) < defaultOrder(id));
    items.splice(before + 1, 0, builtinEntry(id));
    seen.add(id);
  }
  return { v: 1, top, sections: placed };
}

/** Who is looking: signed in, staff (a moderator of any community or an admin), and moderating any community. */
export type SidebarViewer = { signedIn: boolean; staff: boolean; moderates: boolean };

/** A row as a viewer sees it: nothing hidden, no audience left to decide. */
export type ShownEntry =
  | { kind: 'builtin'; id: BuiltinItemId; label?: string; icon?: SidebarIconName | null }
  | { kind: 'link'; id: string; label: string; href: string; icon?: SidebarIconName; newTab?: boolean }
  | { kind: 'divider'; id: string };
export type ShownSection = { kind: 'builtin' | 'custom'; id: string; label?: string; items: ShownEntry[] };
/** The sidebar a viewer sees: what the shell draws. */
export type ShownSidebar = { top: ShownEntry[]; sections: ShownSection[] };

const reaches = (audience: SidebarAudience | undefined, viewer: SidebarViewer) =>
  audience === 'staff' ? viewer.staff : audience === 'signed-in' ? viewer.signedIn : true;

/** The built-ins' own rules, as the sidebar has always had them. */
function builtinShows(id: BuiltinItemId | BuiltinSectionId, viewer: SidebarViewer): boolean {
  switch (id) {
    case 'subscribed':
    case 'saved':
      return viewer.signedIn;
    case 'moderating':
      return viewer.signedIn && viewer.moderates;
    case 'queue':
    case 'moderation':
      return viewer.staff;
    default:
      return true;
  }
}

function shownEntry(entry: SidebarEntry, viewer: SidebarViewer): ShownEntry | null {
  if (entry.hidden) return null;
  if (entry.kind === 'divider') return { kind: 'divider', id: entry.id };
  if (entry.kind === 'builtin') {
    if (!builtinShows(entry.id, viewer)) return null;
    const { hidden: _hidden, ...shown } = entry;
    return shown;
  }
  if (!reaches(entry.audience, viewer)) return null;
  const { hidden: _hidden, audience: _audience, ...shown } = entry;
  return shown;
}

/** A group's rows without a divider at either end or one right after another: the shell draws one before each section. */
function tidy(entries: ShownEntry[]): ShownEntry[] {
  const kept = entries.filter((entry, index) => entry.kind !== 'divider' || (index > 0 && entries[index - 1]?.kind !== 'divider'));
  while (kept.at(-1)?.kind === 'divider') kept.pop();
  while (kept[0]?.kind === 'divider') kept.shift();
  return kept;
}

/**
 * The sidebar `viewer` sees from `layout` (merged with the built-ins first): no hidden row or section, nothing outside
 * its audience or a built-in's rule, and no section left with nothing but dividers. The server works it out for each
 * page, so a hidden or staff-only link never reaches anyone else's page; the editor's preview, for each kind of viewer.
 */
export function sidebarFor(layout: SidebarLayout | null, viewer: SidebarViewer): ShownSidebar {
  const merged = mergeSidebarLayout(layout);
  const entries = (items: SidebarEntry[]) => tidy(items.flatMap((entry) => shownEntry(entry, viewer) ?? []));
  const sections = merged.sections.flatMap((section): ShownSection[] => {
    if (section.hidden) return [];
    if (section.kind === 'builtin' ? !builtinShows(section.id, viewer) : !reaches(section.audience, viewer)) return [];
    const items = entries(section.items);
    if (!items.some((entry) => entry.kind !== 'divider')) return [];
    return [{ kind: section.kind, id: section.id, ...(section.label !== undefined && { label: section.label }), items }];
  });
  return { top: entries(merged.top), sections };
}

/** Whether `href` leaves the site: an absolute address rather than a path. */
export const isExternalHref = (href: string): boolean => !href.startsWith('/');
