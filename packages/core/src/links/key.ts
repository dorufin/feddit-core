import { createHash } from 'node:crypto';

// What counts as the same link (cross-posts): posts whose addresses give one key share one link. Pure; server only
// (the hash). `posts.link_key` holds the key, set by every writer of a post's `url` and filled in for older posts by
// links/fill.ts. A change to the rules here leaves the stored keys as they were: empty the column to have them made again.

/** As core's own limit for a post's link (posts/input.ts); a longer address is not worth a key. */
const longest = 2000;

/** Parameters that say where a reader came from, never which page it is. */
const tracking =
  /^(utm_.*|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid|igsh|igshid|mc_cid|mc_eid|_ga|_gl|ref_src|ref_url)$/i;
/** The share tag of a YouTube or Spotify link; on another site `si` may be anything. */
const shareTag = /(^|\.)(youtube\.com|youtu\.be|spotify\.com)$/;

function nameOf(pair: string): string {
  const name = pair.split('=', 1)[0] ?? '';
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/**
 * The address without what does not change the page: the scheme (http and https alike), `www.`, a default port,
 * trailing slashes, tracking parameters and the fragment. The rest of the query keeps its order, and a fragment that is
 * the page of a one-page app (`#!`, `#/`) stays. Null for anything but http and https, and for an address too long.
 */
export function plainLink(address: string): string | null {
  if (address.length > longest) return null;
  const url = URL.parse(address);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) return null;
  const host = url.host.replace(/^www\./, '');
  const kept = url.search
    .slice(1)
    .split('&')
    .filter((pair) => {
      const name = nameOf(pair);
      return pair !== '' && !tracking.test(name) && !(name === 'si' && shareTag.test(url.hostname));
    });
  const query = kept.length > 0 ? `?${kept.join('&')}` : '';
  const page = /^#[!/]/.test(url.hash) ? url.hash : '';
  return `${host}${url.pathname.replace(/\/+$/, '')}${query}${page}`;
}

/**
 * The key of a post's address: the first 128 bits of the SHA-256 of its plainLink, in a uuid's form, which Postgres
 * keeps in 16 bytes. Null for a post without an address, for one plainLink refuses, and for a picture uploaded here
 * (`origin` is this instance's), which is nobody else's link.
 */
export function linkKey(address: string | null, origin: string): string | null {
  const plain = address === null ? null : plainLink(address);
  if (plain === null || plain.startsWith(`${new URL(origin).host.replace(/^www\./, '')}/media/`)) return null;
  const hex = createHash('sha256').update(plain).digest('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-');
}
