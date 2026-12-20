import type { SidebarIconName } from '@feddit-core/schema/sidebar-icons';
import { Minus, type LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import { sidebarIconData } from './icons-sidebar-data.ts';
import { glyphFor, type SidebarGlyphProps } from './sidebar-glyph.tsx';

// The sidebar's icons by name (admin Sidebar tab; the names are in schema sidebar-icons.ts): every icon an admin may
// give a sidebar item, for the editor's picker and preview. The editor loads it lazily; a public page never does, and
// draws an admin's icons from the data its page brings (web shell/sidebar.tsx).

export type SidebarIconProps = SidebarGlyphProps;

/** Each name's icon, 1em square and hidden from assistive technology unless named, for Sidebar.NavItem's `icon` slot. */
export const sidebarIcons = Object.fromEntries(Object.entries(sidebarIconData).map(([name, data]) => [name, glyphFor(data)])) as Record<
  SidebarIconName,
  ComponentType<SidebarIconProps>
>;

function icon(Glyph: LucideIcon) {
  const Icon = (props: SidebarIconProps) => <Glyph size="1em" focusable="false" {...props} />;
  Icon.displayName = Glyph.displayName;
  return Icon;
}

/** The sidebar editor's Add divider. */
export const MinusIcon = icon(Minus);
