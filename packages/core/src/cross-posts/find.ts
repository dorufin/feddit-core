import type { Uuid } from '@feddit-core/schema/ids';
import { and, inArray, sql, type SQL } from 'drizzle-orm';
import type { NsfwChoice } from '../communities/gate.ts';
import type { Queryable } from '../db/read.ts';
import { posts } from '../db/tables/content.ts';
import { msToInstant, visible } from '../feeds/visible.ts';
import { shownByChoice } from '../posts/feed-predicate.ts';
import type { PostRow, Viewer } from '../posts/read.ts';

// The other discussions of a post's link: posts with the same link key (links/key.ts) in other communities, one for each
// community. What is counted and listed is what the feeds would show this viewer (feeds/visible.ts), so neither tells of a
// post they may not see: a removed or deleted one, one in a closed community, past a block or behind the age gate.

/**
 * Only the newest posts of a link are looked at, before the viewer's rules narrow them, so a link posted hundreds of
 * times costs no more than one posted this often. Older posts of such a link are neither counted nor listed.
 */
export const newestOfLink = 50;

/** The newest live posts of the link `key`, as a table named `posts`, which every condition of a feed is written for. */
const newestWith = (key: SQL, asOf: number) => sql`lateral (
  select * from ${posts} as found
  where found.link_key = ${key} and found.deleted_at is null and found.removed_at is null and found.published_at <= ${msToInstant(asOf)}
  order by found.published_at desc nulls last
  limit ${newestOfLink}
) as ${posts}`;

/** What the viewer may see of them; `nsfw` narrows as it does in a feed (feeds/read.ts FeedRequest). */
const shown = (viewer: Viewer, asOf: number, nsfw: NsfwChoice) => and(...visible('all', viewer, asOf), shownByChoice(nsfw))!;

/** The one query that counts for a whole page of posts. Exported so the performance test can EXPLAIN the very statement. */
export function countQuery(rows: readonly PostRow[], viewer: Viewer, nsfw: NsfwChoice, asOf = Date.now()): SQL {
  return sql`
    select wanted.id, count(distinct ${posts.communityId})::int as count
    from unnest(
      ${sql.param(rows.map(({ id }) => id))}::uuid[],
      ${sql.param(rows.map(({ linkKey }) => linkKey))}::uuid[],
      ${sql.param(rows.map(({ communityId }) => communityId))}::uuid[]
    ) as wanted(id, link_key, community_id)
    cross join ${newestWith(sql`wanted.link_key`, asOf)}
    where ${posts.communityId} <> wanted.community_id and ${shown(viewer, asOf, nsfw)}
    group by wanted.id`;
}

/** In how many other communities each post's link is discussed, by post id; a post without any is not in the map. */
export async function countCrossPosts(
  q: Queryable,
  rows: readonly PostRow[],
  viewer: Viewer,
  nsfw: NsfwChoice,
): Promise<ReadonlyMap<string, number>> {
  const linked = rows.filter(({ linkKey }) => linkKey !== null);
  if (linked.length === 0) return new Map();
  const counted = await q.execute<{ id: string; count: number }>(countQuery(linked, viewer, nsfw));
  return new Map(counted.map(({ id, count }) => [id, count]));
}

/**
 * The discussions of a link the viewer may see, one for each community, most comments first: of two in one community the
 * one with more comments, or the newer. `except` leaves out a community (that of the post being read).
 */
export async function discussionsOf(
  q: Queryable,
  key: string,
  viewer: Viewer,
  { nsfw, except }: { nsfw: NsfwChoice; except?: Uuid },
): Promise<PostRow[]> {
  const asOf = Date.now();
  const elsewhere = except === undefined ? sql`` : sql`${posts.communityId} <> ${except} and`;
  const found = await q.execute<{ id: string; community_id: string }>(sql`
    select ${posts.id}, ${posts.communityId} from ${newestWith(sql`${key}::uuid`, asOf)}
    where ${elsewhere} ${shown(viewer, asOf, nsfw)}
    order by ${posts.commentCount} desc, ${posts.publishedAt} desc, ${posts.id} desc`);
  const seen = new Set<string>();
  const ids = found.flatMap(({ id, community_id }) => (seen.has(community_id) ? [] : (seen.add(community_id), [id])));
  if (ids.length === 0) return [];
  const rows = await q.select().from(posts).where(inArray(posts.id, ids));
  const byId = new Map<string, PostRow>(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
