import { Icon, type LucideIconData, type LucideProps } from 'lucide-react';
import type { ComponentType } from 'react';

// A sidebar icon drawn from Lucide's data for it (icons-sidebar-data.ts), so the shell draws an admin's chosen icon from
// the data the server sends with the page instead of bundling the whole set: lucide-react's Icon, which every Lucide
// component is built on, draws the same markup the icon's own component does.

/** An icon's Lucide data as plain JSON, so the server can send it with a page: its name, aliases and elements. */
export type SidebarGlyphData = { name: string; aliases?: string[]; node: [tag: string, attributes: Record<string, string>][] };
export type SidebarGlyphProps = Omit<LucideProps, 'ref'>;

const made = new Map<string, ComponentType<SidebarGlyphProps>>();

/** The component for one icon's data: 1em square, hidden unless named, as icons.tsx draws its own. One per icon, kept. */
export function glyphFor(data: SidebarGlyphData): ComponentType<SidebarGlyphProps> {
  const key = data.name;
  let Glyph = made.get(key);
  if (!Glyph) {
    // Lucide types an element's attributes as React's SVG props; the data holds only their string values.
    // Icon lists the elements as they are, so each needs a key; the data sent with a page leaves it out.
    const node = data.node.map(([tag, attributes], index) => [tag, { key: `${index}`, ...attributes }]);
    const icon = { ...data, node, size: 24 } as LucideIconData;
    Glyph = (props: SidebarGlyphProps) => <Icon icon={icon} size="1em" focusable="false" {...props} />;
    made.set(key, Glyph);
  }
  return Glyph;
}
