import { browserNames, cookieNames, DEFAULT_SITE_NAME, type BrowserNames } from '@feddit-core/core/site-names';

// The names of the cookies and storage keys the page reads and writes itself (the sidebar's fold, the
// banner's dismissal, the directory's view, drafts, feed places), under COOKIE_PREFIX like the server's.
// Only the server reads the environment: the root loader sends the prefix, and the root document
// adopts it before anything under it renders.

let adopted = DEFAULT_SITE_NAME;

/** The names for this page: the environment's on the server, the root loader's in the browser. */
export const pageNames = (): BrowserNames => (typeof window === 'undefined' ? cookieNames() : browserNames(adopted));

/** The root document's, with the prefix from the root loader. Until then (a failed root loader) the default holds. */
export function adoptCookiePrefix(prefix: string): void {
  adopted = prefix;
}
