import { TabNav } from '@muxui/react';
import type { ReactNode } from 'react';

export interface LinkTabItem {
  /** The tab's address: a path, with its query when the tab is a filter. */
  to: string;
  label: ReactNode;
  /** The page this tab names is the one shown; it gets `aria-current="page"`. */
  active?: boolean;
  /** A stable key when `to` repeats. */
  key?: string;
}

export interface LinkTabsProps {
  /** Names the `nav` landmark, for example "Admin" or "Sort". */
  'aria-label': string;
  items: readonly LinkTabItem[];
  /** `underline` for page sections, `segment` for a compact filter or sort switch. */
  variant?: 'underline' | 'segment';
  size?: 'sm' | 'md' | 'lg';
  /** `vertical`: a column of tabs, the underline on the list's end edge, for an area's tab column. */
  orientation?: 'horizontal' | 'vertical';
  /**
   * Whether a horizontal row becomes Mux's `overflow` row on a phone: an underline row does by default, a segment row
   * where this is set. `false` keeps the underline row at every width, for a row that always fits, such as a bar of one tab.
   */
  phoneOverflow?: boolean;
  /**
   * Where a horizontal row's tabs sit: at the start (the default), or centred in the row, for a row under a centred
   * title (the inbox's). Layout only: the row's underline track still runs its full width, and a phone's row that does
   * not fit still scrolls from its first tab.
   */
  align?: 'start' | 'center';
  className?: string;
}

/**
 * Tabs that are pages: Mux `TabNav`, a `nav` of real links with Mux Tabs' look and motion. The links navigate
 * through the router given to `LocaleProvider`, work before hydration and with scripts off, and each can open in a
 * new tab. The selected mark slides to a newly current tab only while the row stays mounted, so keep it in a part of
 * the page that persists across the navigations it links between.
 *
 * A horizontal row that overflows on a phone renders twice, and link-tabs.css shows one per width: Mux's `overflow` variant on a
 * phone (one line that scrolls sideways, with Mux's arrows once scripts run) and its own variant above it. CSS picks, so
 * the server's first paint is already right, with no switch after hydration; the hidden one is `display: none`, so
 * only one `nav` landmark is exposed. `className` goes on both. `phoneOverflow={false}` draws the underline row alone.
 */
export function LinkTabs({
  'aria-label': label,
  items,
  variant = 'underline',
  size,
  orientation,
  phoneOverflow = variant === 'underline',
  align = 'start',
  className,
}: LinkTabsProps) {
  const id = (item: LinkTabItem) => item.key ?? item.to;
  const current = items.find((item) => item.active);
  const nav = (shown: 'underline' | 'segment' | 'overflow', modifier?: string) => (
    <TabNav
      aria-label={label}
      className={['pb-link-tabs', modifier, align === 'center' && 'pb-link-tabs--center', className].filter(Boolean).join(' ')}
      variant={shown}
      size={size}
      orientation={orientation}
      value={current && id(current)}
      items={items.map((item) => ({ id: id(item), href: item.to, label: item.label }))}
    />
  );
  if (orientation === 'vertical' || !phoneOverflow) return nav(variant);
  return (
    <>
      {nav(variant, 'pb-link-tabs--wide')}
      {nav('overflow', 'pb-link-tabs--phone')}
    </>
  );
}
