import type { SidebarIconName } from '@feddit-core/schema/sidebar-icons';
import {
  BookmarkIcon,
  ClipboardListIcon,
  CompassIcon,
  FileTextIcon,
  HeartHandshakeIcon,
  HouseIcon,
  InfoIcon,
  LockIcon,
  MapPinIcon,
  NetworkIcon,
  ShieldIcon,
  UserCheckIcon,
  type IconProps,
} from '@feddit-core/ui/components/icons';
import { glyphFor, type SidebarGlyphData } from '@feddit-core/ui/components/sidebar-glyph';
import type { ComponentType } from 'react';

// Where a sidebar row's icon comes from on a page. The built-ins' own icons are bundled with the shell, as they always
// were; any other (an admin's choice from the 100) comes as Lucide's data with the page, only for the icons that
// viewer's sidebar uses (shell data `sidebarGlyphs`, data.ts), so no page carries the whole set.

/** The built-ins' shipped icons, bundled. */
export const shippedSidebarIcons: Partial<Record<SidebarIconName, ComponentType<IconProps>>> = {
  house: HouseIcon,
  'user-check': UserCheckIcon,
  'map-pin': MapPinIcon,
  shield: ShieldIcon,
  bookmark: BookmarkIcon,
  'clipboard-list': ClipboardListIcon,
  compass: CompassIcon,
  info: InfoIcon,
  'heart-handshake': HeartHandshakeIcon,
  lock: LockIcon,
  'file-text': FileTextIcon,
  network: NetworkIcon,
};

/** Finds a row's icon by name: undefined for none, so the rail shows the label's first letter. */
export type GlyphOf = (name: SidebarIconName) => ComponentType<IconProps> | undefined;

/** A page's icons: the shipped ones, else those whose data came with the page. */
export const pageGlyphs =
  (data: Partial<Record<string, SidebarGlyphData>> | undefined): GlyphOf =>
  (name) => {
    const shipped = shippedSidebarIcons[name];
    if (shipped) return shipped;
    const glyph = data?.[name];
    return glyph ? glyphFor(glyph) : undefined;
  };
