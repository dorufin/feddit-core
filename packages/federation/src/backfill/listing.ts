import { VoteTotal } from '@feddit-core/core/remote/backfill';
import { type } from 'arktype';
import { fetchJson, FetchFailure, type Fetcher } from '../actors/document.ts';

// A community's own server lists its posts and comments to anyone, with their vote totals:
// Lemmy at /api/v3 and PieFed, in the same shape, at /api/alpha. This reads those two lists,
// newest first. They are believed for which objects exist and for totals, nothing else: the
// text in them is not even read here, and an object is stored only from its own server.

const apis: Readonly<Record<string, string>> = { lemmy: '/api/v3', piefed: '/api/alpha' };

/** Entries asked for on a page. Each comment comes with its whole post, so a page past the document limit is asked for again in small ones. */
export const listingPageSize = 50;
const smallPageSize = 10;

/**
 * Whether `text` is an address an object can be stored and looked up by: a URL with no control
 * character or half a surrogate pair, neither of which the database takes in text or JSON.
 */
export const isObjectId = (text: string): boolean => URL.canParse(text) && !/[\p{Cc}\p{Cs}]/u.test(text);

const ObjectId = type('string').narrow(isObjectId);
const state = { ap_id: ObjectId, published: 'string.date', removed: 'boolean', deleted: 'boolean' } as const;
/** The community as its server names it: its ap_id, and its number there. */
const community = { actor_id: 'string', id: 'number.integer' } as const;
const PostEntry = type({ post: state, community, counts: 'unknown' });
const CommentEntry = type({
  /** The ids, on that server, of the comments from the top of the thread down to this one, after a 0. */
  comment: { ...state, path: /^0(\.\d+)+$/ },
  post: { ap_id: ObjectId },
  community,
  counts: 'unknown',
});
const Totals = type({ upvotes: VoteTotal, downvotes: VoteTotal });

type Listed = {
  apId: string;
  publishedAt: Date;
  /** Null when they are not totals a post could have. */
  totals: typeof Totals.infer | null;
};
/** `communityNumber` is what the comment list is asked for by. */
export type ListedPost = Listed & { communityNumber: number };
export type ListedComment = Listed & {
  /** Removed or deleted there. */
  gone: boolean;
  postApId: string;
  /** Its number on that server, which gave the parent a lower one. */
  id: number;
  /** Null for a comment on the post itself. */
  parentId: number | null;
};

const listed = (object: { ap_id: string; published: string }, counts: unknown): Listed => {
  const totals = Totals(counts);
  return { apId: object.ap_id, publishedAt: new Date(object.published), totals: totals instanceof type.errors ? null : totals };
};

/** Null for what cannot be read, and for a post of any other community than `of`. */
function postOf(raw: unknown, of: string): ListedPost | null {
  const entry = PostEntry(raw);
  if (entry instanceof type.errors || entry.community.actor_id !== of) return null;
  return { ...listed(entry.post, entry.counts), communityNumber: entry.community.id };
}

function commentOf(raw: unknown, of: string): ListedComment | null {
  const entry = CommentEntry(raw);
  if (entry instanceof type.errors || entry.community.actor_id !== of) return null;
  const { comment, post, counts } = entry;
  const [id = 0, parentId = 0] = comment.path.split('.').map(Number).reverse();
  return { ...listed(comment, counts), gone: comment.removed || comment.deleted, postApId: post.ap_id, id, parentId: parentId || null };
}

/** Its pages from the newest, until one is empty. Entries `read` answers null for are left out; a page it cannot read throws FetchFailure. */
async function* pages<T>(base: URL, key: 'posts' | 'comments', read: (raw: unknown) => T | null, fetch: Fetcher): AsyncGenerator<T[]> {
  let size = listingPageSize;
  for (let page = 1; ; page++) {
    const url = new URL(base);
    url.searchParams.set('limit', String(size));
    url.searchParams.set('page', String(page));
    let json: unknown;
    try {
      // Unsigned, and a redirect is a failure: the list comes from the community's own origin or not at all.
      ({ json } = await fetchJson(url.href, fetch, 'application/json', { maxRedirects: 0 }));
    } catch (error) {
      if (!(error instanceof FetchFailure) || error.reason !== 'too_large' || size === smallPageSize) throw error;
      // The same place in the list: the loop's step brings the page to the first small one.
      page = ((page - 1) * size) / smallPageSize;
      size = smallPageSize;
      continue;
    }
    const entries = typeof json === 'object' && json !== null ? (json as Record<string, unknown>)[key] : undefined;
    if (!Array.isArray(entries)) throw new FetchFailure('not_json', `${url.href} lists no ${key}`);
    if (entries.length === 0) return;
    yield entries.map(read).filter((entry) => entry !== null);
  }
}

export type CommunityListing = {
  /** Where it is read from: what vouches for a comment found in it. */
  url: string;
  posts(): AsyncGenerator<ListedPost[]>;
  /** `communityNumber` as a listed post has it: PieFed heeds a community's name for posts only, and would list everyone's comments. */
  comments(communityNumber: number): AsyncGenerator<ListedComment[]>;
};

/** The public listing of a community, by the software its server runs; null for software that has none we read. */
export function communityListing(
  community: { apId: string; name: string; software: string | null },
  fetch: Fetcher,
): CommunityListing | null {
  const api = community.software === null || !Object.hasOwn(apis, community.software) ? undefined : apis[community.software];
  if (api === undefined) return null;
  const { apId, name } = community;
  const at = (path: string, more: Record<string, string> = {}) => {
    const url = new URL(`${api}/${path}/list`, apId);
    url.search = new URLSearchParams({ community_name: name, type_: 'All', sort: 'New', ...more }).toString();
    return url;
  };
  return {
    url: at('comment').href,
    posts: () => pages(at('post'), 'posts', (raw) => postOf(raw, apId), fetch),
    comments: (communityNumber) =>
      pages(at('comment', { community_id: String(communityNumber) }), 'comments', (raw) => commentOf(raw, apId), fetch),
  };
}
