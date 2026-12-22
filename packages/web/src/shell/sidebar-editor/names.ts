import { isBuiltinSectionId, topGroup, type SidebarEntry, type SidebarLayout, type SidebarSection } from '@feddit-core/schema/sidebar';
import type { SidebarIconName } from '@feddit-core/schema/sidebar-icons';
import type { useTranslate } from '../../i18n/use-translate.ts';
import { builtinRow, builtinSectionLabel } from '../sidebar-builtins.ts';

// What the editor calls each row and section, and the icon it shows: the admin's label, else the built-in's name in
// the reader's language; the site section is the site's name until it has one of its own.

type Translate = ReturnType<typeof useTranslate>['t'];

export function entryName(t: Translate, entry: SidebarEntry): string {
  if (entry.kind === 'divider') return t('sidebar', 'row.divider');
  if (entry.kind === 'link') return entry.label;
  return entry.label ?? builtinRow(t, entry.id).label;
}

export function sectionName(t: Translate, section: SidebarSection, siteName: string): string {
  if (section.label !== undefined) return section.label;
  return section.kind === 'builtin' && isBuiltinSectionId(section.id) ? builtinSectionLabel(t, section.id, siteName) : '';
}

/** A group's name: Top items, or its section's. */
export function groupName(t: Translate, layout: SidebarLayout, group: string, siteName: string): string {
  if (group === topGroup) return t('sidebar', 'section.top');
  const section = layout.sections.find(({ id }) => id === group);
  return section ? sectionName(t, section, siteName) : '';
}

/** The icon a row shows: its own, else a built-in's shipped one; null for none. */
export function entryIcon(t: Translate, entry: SidebarEntry): SidebarIconName | null {
  if (entry.kind === 'divider') return null;
  if (entry.kind === 'link') return entry.icon ?? null;
  if (entry.id === 'community-list') return 'users';
  return entry.icon === undefined ? builtinRow(t, entry.id).icon : entry.icon;
}
