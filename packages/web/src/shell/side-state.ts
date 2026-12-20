import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { pageNames } from './browser-names.ts';

// Whether the sidebar is open or folded into its icon rail (Commons). The viewer's choice is kept in a
// cookie of the shell's own, so the server draws the page with it and a reload moves nothing. Until
// they choose, the sidebar follows the window, folded below WIDE_AT, and the cookie remembers how the
// window was last time: only the first visit from a narrow window is drawn open and then folds.

/**
 * The window width from which the open sidebar still leaves the right rail its room, so the sidebar folds
 * before the rail gives way (shell.css): the page beside the sidebar keeps the rail while it is 62rem
 * (992px) wide inside its two gutters (Mux's inset large, 19.8px), and the open sidebar is 16rem and its
 * 1px edge, so 257 + 2 × 19.8 + 992 = 1288.6px. Beside the rail the centre is then 992 − 312 = 680px, the
 * narrowest it gets there (its widest is 968px, shell.css). With classic always-on scrollbars the media query counts the scrollbar and
 * the container query does not, so there the rail goes a scrollbar's width before the sidebar folds.
 */
export const WIDE_AT = 1289;

/** The viewer's choice ('open' or 'rail'), else how the window was when last seen ('narrow', or '' for wide). */
export type SideCookie = 'open' | 'rail' | 'narrow' | '';

const oneYear = 365 * 24 * 60 * 60;
const chosen = (value: SideCookie) => value === 'open' || value === 'rail';

/** The cookie's value, read from a Cookie header; anything else is ''. */
export function parseSideCookie(cookieHeader: string | null | undefined): SideCookie {
  const name = pageNames().side;
  const raw = cookieHeader
    ?.split(';')
    .map((pair) => pair.trim())
    .find((pair) => pair.startsWith(`${name}=`))
    ?.slice(name.length + 1);
  return raw === 'open' || raw === 'rail' || raw === 'narrow' ? raw : '';
}

/** Whether the server draws the sidebar folded for this cookie. */
export const foldedFor = (value: SideCookie) => value === 'rail' || value === 'narrow';

/** Stores the value for a year ('' clears it). A display choice only, so the page writes it itself. */
function store(value: SideCookie) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${pageNames().side}=${value}; Path=/; Max-Age=${value ? oneYear : 0}; SameSite=Lax${secure}`;
}

/**
 * The sidebar's fold for Sidebar.Provider, starting from the cookie the root loader read (`initial`),
 * so the first render matches the server's. After hydration, while the viewer has not chosen, it
 * follows the window across WIDE_AT; `setCollapsed` is the viewer's choice, kept from then on.
 */
export function useSideFold(initial: SideCookie): { collapsed: boolean; setCollapsed: (collapsed: boolean) => void } {
  const [value, setValue] = useState(initial);
  const isChosen = chosen(value);

  useEffect(() => {
    if (isChosen) return;
    const wide = matchMedia(`(min-width: ${WIDE_AT}px)`);
    // The cookie is what this keeps in step with the window, so it is read rather than the state.
    const follow = () => {
      const stored = parseSideCookie(document.cookie);
      if (chosen(stored)) return;
      const next: SideCookie = wide.matches ? '' : 'narrow';
      if (next !== stored) store(next);
      setValue(next);
    };
    follow();
    wide.addEventListener('change', follow);
    return () => wide.removeEventListener('change', follow);
  }, [isChosen]);

  const setCollapsed = useCallback((collapsed: boolean) => {
    const next: SideCookie = collapsed ? 'rail' : 'open';
    store(next);
    setValue(next);
  }, []);

  return { collapsed: foldedFor(value), setCollapsed };
}

/**
 * A sidebar section that folds (Commons), by its id in the sidebar's layout: the built-in moderation, communities and
 * site, or an admin's own section's id (one word, schema sidebar-check.ts), so the names stored here stay space-free.
 */
export type SideSection = string;

// Which sections the viewer folded, remembered in this browser (Commons) as their names, space-separated.
// The server and hydration draw every section open, so no section is closed before its button works and
// none is closed with scripts off; a remembered fold applies just after hydration.
const sectionListeners = new Set<() => void>();
// This page's latest choice wins over storage, so a fold holds even where storage refuses it.
let folded: string | undefined;
const readSections = () => {
  if (folded !== undefined) return folded;
  try {
    return localStorage.getItem(pageNames().sideSections) ?? '';
  } catch {
    return '';
  }
};
const subscribeSections = (listener: () => void) => {
  sectionListeners.add(listener);
  return () => sectionListeners.delete(listener);
};

/** Whether each section is open, and the viewer's choice to fold or open one. */
export function useSectionFolds(): { isOpen: (section: SideSection) => boolean; setOpen: (section: SideSection, open: boolean) => void } {
  const stored = useSyncExternalStore(subscribeSections, readSections, () => '');
  const closed = new Set(stored.split(' ').filter(Boolean));
  const setOpen = useCallback((section: SideSection, open: boolean) => {
    const next = new Set(readSections().split(' ').filter(Boolean));
    if (open) next.delete(section);
    else next.add(section);
    folded = [...next].join(' ');
    try {
      localStorage.setItem(pageNames().sideSections, folded);
    } catch {
      // Storage refused: the fold holds until the page is reloaded.
    }
    for (const listener of sectionListeners) listener();
  }, []);
  return { isOpen: (section) => !closed.has(section), setOpen };
}
