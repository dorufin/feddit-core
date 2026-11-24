import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';

// The router keeps each page's data a while (router.tsx): a return within KEEP_MS draws it again with no
// request, and a hover's preload serves the click that follows it.

/** How long a page's loaded data serves a return to it, and a preload the click after it. */
export const KEEP_MS = 30_000;

/**
 * A route that always loads fresh (the report queue, the Moderating feed, the inbox, Bans, Peers): every arrival
 * asks the server again; a hover's preload serves only the click right after it, for a few seconds. A return draws
 * what it had at once, in the reader's place, and the new answer replaces it when it comes (the router's background
 * reload). A route that must never show its old answer would add a loader of the form
 * `{ handler, staleReloadMode: 'blocking' }`, as takesOnce's routes do.
 */
export const alwaysFresh = { staleTime: 0, preloadStaleTime: 5_000 } as const;

/**
 * A route whose loader uses something up or spends it (an emailed link, an invite lookup's budget, a one-time
 * notice, the recovery codes shown once): never fetched ahead (shell/client-links.ts refuses its links) and never
 * drawn from kept data, which would show the notice or the codes again. A loader that takes a notice or the codes
 * is also of the form `{ handler, staleReloadMode: 'blocking' }`, so a return never shows the old answer first.
 */
export const takesOnce = { preload: false, staleTime: 0 } as const;

/** Whether a request changes something on the server: any of the app's own but a GET, and the post page's visit. */
function changes(input: RequestInfo | URL, init: RequestInit | undefined): boolean {
  const request = input instanceof Request ? input : null;
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return false;
  const url = new URL(request?.url ?? String(input), window.location.href);
  // The visit only moves what is new since the last one (comments/-ui/new-since.tsx), which the post refreshes itself.
  return url.origin === window.location.origin && !url.pathname.endsWith('/visit');
}

/**
 * After anything the viewer changes (a form, a vote, a join, a save, a moderation action), the data the router
 * keeps for other pages and its preloads are dropped, so no page returns with what was true before. Every such
 * change goes through `fetch` (the enhanced forms and the server functions alike), so this is one seam for all of
 * them. The page on screen refreshes itself as it did before (router.invalidate() where it changes), but its own
 * data, from before the change, is kept once the reader leaves it, so the next navigation drops what is kept too.
 * A form posted without scripts loads a new document, which starts with nothing kept.
 */
export function useForgetKeptAfterChanges(): void {
  const router = useRouter();
  useEffect(() => {
    let changed = false;
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      if (changes(input, init)) {
        changed = true;
        router.clearCache();
      }
      return response;
    };
    const left = router.subscribe('onResolved', () => {
      if (!changed) return;
      changed = false;
      router.clearCache();
    });
    return () => {
      window.fetch = original;
      left();
    };
  }, [router]);
}

/**
 * While a loading host stands in for the page (shell/pending.tsx, a busy <main>), the window's scroll is not the
 * reader's: the page got shorter and the browser moved the window. The router records where a page was from the
 * scrolls it sees, and a quick Back, before the next page arrives, would record that for the page being left and
 * return the reader to the top. Such scrolls are kept from it (a window listener runs before the document's).
 */
export function useScrollKeptThroughLoading(): void {
  useEffect(() => {
    const hide = (event: Event) => {
      if (event.target === document && document.querySelector('#pb-main main[aria-busy="true"]')) event.stopImmediatePropagation();
    };
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, []);
}
