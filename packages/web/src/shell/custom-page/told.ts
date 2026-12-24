import { isSitePath } from '../site-path.ts';
import { CODE_STARTS } from './document.ts';

// What a sealed page tells the page around it (document.ts). It runs an admin's code, so nothing it sends is trusted:
// each message is one of three things, or nothing.

/** No page is taller than this inside the site: one that sizes itself by the window would grow without end. */
const TALLEST = 20_000;

export type Told =
  | { kind: 'height'; height: number }
  /** A place on the same page, this far from its top. */
  | { kind: 'place'; top: number }
  /** A page of this site. */
  | { kind: 'page'; href: string; newTab: boolean }
  /** Another site, over https. */
  | { kind: 'site'; href: string }
  /** A script's error, with the code's own line, null for an unknown one. */
  | { kind: 'error'; message: string; line: number | null };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** A message's data as one of those, or null for anything else. `here` is the address of the page around it. */
export function told(data: unknown, here: string): Told | null {
  const said = isRecord(data) ? data.feddit : null;
  if (!isRecord(said)) return null;
  const { height, open, at, newTab, error, line } = said;
  if (isNumber(height)) return { kind: 'height', height: Math.min(Math.max(0, height), TALLEST) };
  if (typeof error === 'string')
    return { kind: 'error', message: error.slice(0, 500), line: isNumber(line) && line >= CODE_STARTS ? line - CODE_STARTS + 1 : null };
  if (typeof open !== 'string') return null;
  if (isNumber(at)) return { kind: 'place', top: at };
  if (!URL.canParse(open, here)) return null;
  const url = new URL(open, here);
  const site = new URL(here);
  // The scheme as well: a blob: address has its maker's origin.
  if (url.origin === site.origin && url.protocol === site.protocol)
    return isSitePath(url.pathname) ? { kind: 'page', href: url.pathname + url.search + url.hash, newTab: newTab === true } : null;
  return url.protocol === 'https:' ? { kind: 'site', href: url.href } : null;
}
