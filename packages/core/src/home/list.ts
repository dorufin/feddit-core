import type { Lookup } from '../resolve/outcome.ts';
import { parseLookup } from '../resolve/parse.ts';

// A pasted list of communities, one address a line. Pure, so a form can count the lines as typed.

export const maxLines = 500;
const maxAddress = 300;

/** A bullet or a number before the address, as lists are often copied. */
const lead = /^(?:[-*+•–—]|\d{1,4}[.)])\s+/;
/** What a sentence or a note leaves on either side of an address. */
const around = /^[<("'`]+|[>)"'`,;:.]+$/g;

export type ListLine = { address: string; host: string };

/**
 * The address of a line as a community's: any handle names one here (`@name@host`, as some servers
 * write a community, too). Null when it is no address.
 */
export function communityLookup(address: string): Lookup | null {
  const lookup = parseLookup(address);
  return lookup?.kind === 'handle' ? { ...lookup, sigil: '!' } : lookup;
}

/** One spelling for an address, so a repeat is found: a handle in lower case, a link without its fragment and last slash. */
const key = (address: string, lookup: Lookup | null): string => {
  if (!lookup) return address;
  if (lookup.kind === 'handle') return `${lookup.name}@${lookup.host}`.toLowerCase();
  return lookup.url.replace(/#.*$/, '').replace(/\/$/, '');
};

/**
 * The addresses of a pasted list, in order: blank lines and repeats dropped, and whatever follows an
 * address on its line (a title, a count) ignored. A line that starts with no address stays, with no
 * host, so its author is told.
 */
export function parseList(text: string): ListLine[] {
  const lines = new Map<string, ListLine>();
  for (const raw of text.split(/[\r\n]+/)) {
    const line = raw.replace(/\p{Cc}/gu, ' ').trim();
    if (line === '') continue;
    const [word = ''] = line.replace(lead, '').split(/\s/);
    const address = word.replace(around, '') || line;
    const lookup = communityLookup(address);
    const shown = lookup ? address : line.slice(0, maxAddress);
    const id = key(shown, lookup);
    if (!lines.has(id))
      lines.set(id, { address: shown, host: lookup ? (lookup.kind === 'handle' ? lookup.host : new URL(lookup.url).host) : '' });
  }
  return [...lines.values()];
}
