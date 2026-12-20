import { LinkTabs, type LinkTabsProps } from './link-tabs.tsx';

/**
 * A page's section tabs under the frame's view header (Commons; a moderator's Reports tab on the admin pages, where
 * an admin has TabColumn instead): LinkTabs at the column's gutter, on a rule across the column, the same underline
 * row on a phone as on a wide screen (a bar of one or two tabs always fits). Real links, so they work before
 * hydration and with scripts off.
 */
export function SectionTabs({ className, ...props }: LinkTabsProps) {
  return <LinkTabs phoneOverflow={false} {...props} className={['pb-section-tabs', className].filter(Boolean).join(' ')} />;
}
