import type { ReactNode } from 'react';
import { LinkTabs, type LinkTabItem } from './link-tabs.tsx';

export interface TabColumnProps {
  /** Names the tabs' `nav` landmark ("Admin sections", "Settings"). */
  'aria-label': string;
  items: readonly LinkTabItem[];
  /**
   * The area's own page (/admin, /settings): the tabs are the page, with nothing open beside them. On a phone they
   * run the column's width; on any other page a phone hides them, and the page's bar links up to this one. Any
   * `children` still render, bare after the tabs: the list route's own component, which draws nothing.
   */
  list?: boolean;
  /** The column's own classes (the page's padding, `pb-page`). */
  className?: string;
  /** Classes for the box beside the tabs that holds `children` (the page). */
  bodyClassName?: string;
  children?: ReactNode;
}

/**
 * An area's pages beside their tabs (the admin pages, the account settings): vertical LinkTabs (Mux TabNav,
 * underline) in a column at the page's start, the page beside it, at every width above a phone. Real links, so they
 * work before hydration and with scripts off. Layout only (tab-column.css); Mux draws the tabs. Render it in the
 * area's layout, around the pages it links between, so it stays mounted from one to the next and the selected mark
 * slides to the new tab; switching `list` keeps it mounted too.
 */
export function TabColumn({ 'aria-label': label, items, list = false, className, bodyClassName, children }: TabColumnProps) {
  return (
    <div className={['pb-tab-column', className].filter(Boolean).join(' ')} data-list={list || undefined}>
      <div className="pb-tab-column__tabs">
        <LinkTabs aria-label={label} items={items} orientation="vertical" />
      </div>
      {list ? children : <div className={['pb-tab-column__body', bodyClassName].filter(Boolean).join(' ')}>{children}</div>}
    </div>
  );
}
