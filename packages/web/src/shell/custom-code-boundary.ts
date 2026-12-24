import { redirect, type ParsedLocation } from '@tanstack/react-router';
import { customCodeApplies } from './custom-code-pages.ts';

// An admin's custom code is in a document only when the server rendered it for a page the code applies to
// (server/custom-code.ts), and a script it started keeps running however the router moves on. So a navigation loads
// the whole document whenever the page it goes to should have code and this document has none, or the other way
// round: a page the code is kept from (sign-in, admin, the security settings) never runs under a script of it, and a
// page it applies to always has it. Every other move stays client-side; with no code set, all of them do. In the
// browser only.

/** The route ids (root first) the router matches a path to: its own matcher, so case and trailing slashes count as it counts them. */
type RouteIdsOf = (pathname: string) => readonly string[];

/** Whether this document carries code (decided at hydration), whether any is set now, and the matcher. */
let page: { hasCode: boolean; codeSet: boolean; routeIdsOf: RouteIdsOf } | null = null;

/**
 * From the root component's render (__root.tsx). The first call, at hydration, records whether the document came
 * with code: some was set and the page it rendered is one it applies to. Every call keeps whether code is set, from
 * the root data, which a save refreshes.
 */
export function noteCustomCode(codeSet: boolean, routeIdsOf: RouteIdsOf, renderedPath: string): void {
  if (typeof window === 'undefined') return;
  page = { hasCode: page ? page.hasCode : codeSet && customCodeApplies(routeIdsOf(renderedPath)), codeSet, routeIdsOf };
}

/**
 * The root route's beforeLoad: a navigation (a link, a redirect, Back) to a page that should have code when this
 * document has none, or none when it has some, becomes a full load of that address (loadDocument).
 * A hover's preload is left alone.
 */
export function reloadAcrossCustomCode({
  location,
  preload,
}: {
  location: Pick<ParsedLocation, 'pathname' | 'publicHref'>;
  preload: boolean;
}): void | Promise<never> {
  if (typeof window === 'undefined' || preload || !page || (!page.codeSet && !page.hasCode)) return;
  // Code taken away since this document loaded counts too: the next page loads without it.
  const wanted = page.codeSet && customCodeApplies(page.routeIdsOf(location.pathname));
  if (wanted === page.hasCode) return;
  return loadDocument(location);
}

/**
 * Loads the whole document at a navigation's address in place of rendering it here: from beforeLoad or a loader, in
 * the browser only. Never returns; at the address already in the bar it reloads, as going there again with a #fragment
 * would only scroll.
 */
export function loadDocument(location: Pick<ParsedLocation, 'publicHref'>): Promise<never> {
  if (new URL(location.publicHref, window.location.href).href !== window.location.href)
    throw redirect({ href: location.publicHref, reloadDocument: true });
  window.location.reload();
  return new Promise<never>(() => {});
}
