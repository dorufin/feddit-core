import { type } from 'arktype';
import { cookieNames } from '../site-names.ts';

// Display preferences for the MVP live in one cookie, so a request renders the chosen density
// and colour scheme on the server with no flash. A per-account copy would need an authz
// action and an event type; it is not built.

// 'classic' is an old cookie's value: Classic and Compact became one view, Compact, so it reads (and is stored) as compact.
const Density = type("'card' | 'classic' | 'compact'").pipe((density) => (density === 'classic' ? 'compact' : density));
const Scheme = type("'system' | 'light' | 'dark' | 'black'");

// 'mine' is the stored order of the pins, which their moves change.
const Starred = type("'az' | 'mine'");

/**
 * The feed density, the colour scheme ('black' is an old cookie's value: the choice is gone and it renders as dark) and
 * the order of the starred communities, which a page from before there was one leaves out.
 */
export const Prefs = type({ density: Density, scheme: Scheme, starred: Starred.default('az') });
export type Prefs = typeof Prefs.infer;

export const defaultPrefs: Prefs = { density: 'card', scheme: 'system', starred: 'az' };

const oneYear = 365 * 24 * 60 * 60;

/** The cookie's value, read from a Cookie header; a missing cookie or a bad field falls back to its default. */
export function parsePrefs(cookieHeader: string | null | undefined): Prefs {
  const name = cookieNames().prefs;
  const raw = cookieHeader
    ?.split(';')
    .map((pair) => pair.trim())
    .find((pair) => pair.startsWith(`${name}=`))
    ?.slice(name.length + 1);
  // The value is a query string (density=card&scheme=black); it is never URL-decoded further than that.
  const fields = new URLSearchParams(raw ?? '');
  const density = Density(fields.get('density'));
  const scheme = Scheme(fields.get('scheme'));
  const starred = Starred(fields.get('starred'));
  return {
    density: density instanceof type.errors ? defaultPrefs.density : density,
    scheme: scheme instanceof type.errors ? defaultPrefs.scheme : scheme,
    starred: starred instanceof type.errors ? defaultPrefs.starred : starred,
  };
}

/** A Set-Cookie value that stores `prefs` for a year. HttpOnly: only the server reads it. */
export function prefsSetCookie(prefs: Prefs, { secure }: { secure: boolean }): string {
  const value = new URLSearchParams({ density: prefs.density, scheme: prefs.scheme, starred: prefs.starred }).toString();
  return `${cookieNames().prefs}=${value}; Path=/; Max-Age=${oneYear}; SameSite=Lax; HttpOnly${secure ? '; Secure' : ''}`;
}
