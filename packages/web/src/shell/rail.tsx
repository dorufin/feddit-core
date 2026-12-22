import type { ReactNode } from 'react';

/**
 * The right rail (Commons): what explains the place a page shows (a feed's, a community's charter, a
 * post's cast), in RailPanels. A route renders it beside its <main>, as its sibling, and the frame's
 * grid (#pb-main, shell.css) puts it in the column right of the centre, where it scrolls with the
 * page. The centre column sits on the window's centre line either way, the rail
 * hanging to its right. Where the page is narrower than 62rem the rail gives way, before the phone layout
 * does, so a route shows what the rail held inside its view there itself. Server rendered: it reads
 * the same with scripts off. It is one panel, flush with the header or the site banner above it, its
 * RailPanels the sections, a line between them (rail-panel.css); what the page is about comes first, a
 * moderator's tools second. `className` is the page's own, for what it styles inside them.
 */
export function Rail({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <aside className={className ? `pb-rail pb-panels ${className}` : 'pb-rail pb-panels'} aria-label={label}>
      {children}
    </aside>
  );
}
