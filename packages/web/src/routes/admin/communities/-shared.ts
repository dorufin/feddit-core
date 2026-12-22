import type { AdminCommunity, HomeAdd } from '@feddit-core/schema/api/admin-home';
import { type } from 'arktype';
import { adminPaths, communityPath } from '../../../shell/paths.ts';

// What the Communities tab's page, its loader (-load.ts) and its POST (-post.ts) share, with nothing of the
// server's, so the browser bundle never pulls that in.

export const shows = ['all', 'home', 'off', 'removed'] as const;
export type Show = (typeof shows)[number];
const Show = type.enumerated(...shows);

/** Which communities the list has: a filter, a search and the last row of the page before (`<members>.<id>`). */
export type View = { show: Show; q: string; after?: string | undefined };

/** An address's value as the text it was: the router reads `true`, `null` and numbers as such, and the database takes no NUL. */
const SearchText = type('string | number | boolean | null').pipe((value) => String(value).replaceAll('\0', ''));

export const Search = type({
  'show?': SearchText,
  'q?': SearchText,
  'after?': SearchText,
  /** Add communities is open: `1`, or the address it starts with. */
  'add?': SearchText,
  /** A list being added, by its id; without it the page picks one (-read.ts). */
  'job?': SearchText,
  /** The community whose removal is asked about, in its row, for a browser without scripts. */
  'remove?': SearchText,
  'error?': SearchText,
});
export type Search = typeof Search.infer;

export const viewOf = ({ show, q = '', after }: Pick<Search, 'show' | 'q' | 'after'>): View => ({
  show: Show.allows(show) ? show : 'all',
  q: q.trim().slice(0, 300),
  after,
});

/** The tab at a view, with what else is open on it. */
export function hrefOf({ show, q, after }: View, more: Pick<Search, 'add' | 'job' | 'remove'> = {}): string {
  const search = new URLSearchParams({ ...(show !== 'all' && { show }), ...(q && { q }), ...(after && { after }) });
  for (const [name, value] of Object.entries(more)) if (value) search.set(name, value);
  return `${adminPaths.communities}${search.size > 0 ? `?${search}` : ''}`;
}

/** A community of the list: the admin API's row, with its picture. */
export type CommunityRow = AdminCommunity & {
  initial: string;
  iconSrc: string | null;
  /** Its last post is over 90 days old. */
  quiet: boolean;
};

export type Add = typeof HomeAdd.infer;

/** Its page; the API's handles name this server too. */
export const pathOf = ({ handle, local }: Pick<CommunityRow, 'handle' | 'local'>) =>
  communityPath({ handle: local ? handle.slice(0, handle.lastIndexOf('@')) : handle });
