import { isSitePath } from '../site-path.ts';
import { CODE_STARTS } from './document.ts';

// What a sealed page tells the page around it (document.ts), checked by its shape: `told` for what any code in it may
// say, `pressed` for what came through the port its own script keeps.

/** No page is taller than this inside the site: one that sizes itself by the window would grow without end. */
const TALLEST = 20_000;

export type Told =
  | { kind: 'height'; height: number }
  /** A script's error, with the code's own line, null for an unknown one. */
  | { kind: 'error'; message: string; line: number | null };

export type Pressed =
  /** Something in the page, a link or not. */
  | { kind: 'press' }
  /** A link to a place on the same page, this far from its top. */
  | { kind: 'place'; top: number }
  /** One to a page of this site. */
  | { kind: 'page'; href: string; newTab: boolean }
  /** One to another site, over https. */
  | { kind: 'site'; href: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** A message's data as one of those, or null for anything else. */
export function told(data: unknown): Told | null {
  const said = isRecord(data) ? data.feddit : null;
  if (!isRecord(said)) return null;
  const { height, error, line } = said;
  if (isNumber(height)) return { kind: 'height', height: Math.min(Math.max(0, height), TALLEST) };
  if (typeof error !== 'string') return null;
  return { kind: 'error', message: error.slice(0, 500), line: isNumber(line) && line >= CODE_STARTS ? line - CODE_STARTS + 1 : null };
}

/**
 * What the port said as one of those, or null for a link that leads nowhere it may: the press is real, but the page's
 * code chose the address. `here` is the address of the page around it.
 */
export function pressed(data: unknown, here: string): Pressed | null {
  if (!isRecord(data)) return null;
  const { open, at, newTab } = data;
  if (data.pressed === true) return { kind: 'press' };
  if (isNumber(at)) return { kind: 'place', top: at };
  if (typeof open !== 'string' || !URL.canParse(open, here)) return null;
  const url = new URL(open, here);
  const site = new URL(here);
  // The scheme as well: a blob: address has its maker's origin.
  if (url.origin === site.origin && url.protocol === site.protocol)
    return isSitePath(url.pathname) ? { kind: 'page', href: url.pathname + url.search + url.hash, newTab: newTab === true } : null;
  return url.protocol === 'https:' ? { kind: 'site', href: url.href } : null;
}
