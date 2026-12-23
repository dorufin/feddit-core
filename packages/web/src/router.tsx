import { catchBack } from '@feddit-core/ui/picture-viewer/back.ts';
import { createRouter, type AnyRoute, type ParsedLocation } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';
import { PageError } from './shell/error-page.tsx';
import { KEEP_MS } from './shell/kept-pages.ts';
import { logRouteFailure } from './shell/route-failure.ts';

/** Routes whose server-side onError already hides the cause (the route objects outlive each request's router). */
const guarded = new WeakSet<AnyRoute>();

/**
 * On the server, a route's failure (loader, beforeLoad, search or params) is logged, without
 * anything the visitor typed (shell/route-failure.ts), and replaced
 * with a bare error before the router stores it: the stored error is serialised into the page
 * for hydration, and its message (a database address, a validation dump) is not for visitors.
 * The page still renders PageError with a 5xx status. Redirects and not-found never reach onError.
 */
function hideServerErrors(routes: readonly AnyRoute[]): void {
  for (const route of routes) {
    if (guarded.has(route)) continue;
    guarded.add(route);
    const own = route.options.onError;
    route.options.onError = (error: unknown) => {
      own?.(error);
      logRouteFailure(route.id, error);
      throw new Error('route failed');
    };
  }
}

export function getRouter() {
  // Scroll restoration, except at hydration. The server's page carries the router's inline
  // script, which puts the page where it was (or at the top, or at the #fragment) before the first
  // paint; the router would do it again on its first render, and by then a person may have
  // scrolled: the page jumped back, and a press made while it hydrated was released over
  // whatever had moved under the pointer, so it was lost.
  //
  // The server asks too, whether to print the script: yes, except on a page that opens at a refused field (`field` in
  // its address). The browser goes to that field, or to the #fragment, by itself, and a script that arrives after its
  // first frame, as over a slow connection, would take the page from the field back to the top.
  //
  // The router saves a position only for what it saw scroll since its last render, and it has just
  // forgotten that list when it asks: one scroll event on the document puts the window back on it,
  // so the position kept here is the one Back returns to, even if the reader does not scroll again.
  let hydrating = typeof document !== 'undefined';
  const scrollRestoration = ({ location }: { location: ParsedLocation }) => {
    if (typeof document === 'undefined') return !('field' in location.search);
    if (!hydrating) return true;
    hydrating = false;
    document.dispatchEvent(new Event('scroll'));
    return false;
  };
  // Before the router's own listener: Back closes an open picture first.
  if (typeof document !== 'undefined') catchBack();
  const router = createRouter({
    routeTree,
    scrollRestoration,
    defaultErrorComponent: PageError,
    // A page whose data is not in hand shows its loading host (a skeleton in the frame) on the press, with no wait,
    // and keeps it at least 200 ms once shown, so a load that ends just after it appears does not flash it. A route
    // whose own links only change its search waits 150 ms instead (pendingInPlace, shell/kept-pages.ts). The
    // window's scroll while a host stands in is not recorded as the reader's place (useScrollKeptThroughLoading).
    defaultPendingMs: 0,
    defaultPendingMinMs: 200,
    // A page's data serves a return to it for 30 s, and a hover's preload the click after it (shell/kept-pages.ts);
    // a few routes always load fresh (alwaysFresh), and a change the viewer makes drops what is kept.
    defaultStaleTime: KEEP_MS,
    defaultPreloadStaleTime: KEEP_MS,
  });
  if (router.isServer) hideServerErrors(Object.values(router.routesById));
  return router;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
