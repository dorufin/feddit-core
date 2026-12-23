import type { Uuid } from '@feddit-core/schema/ids';
import { sql } from 'drizzle-orm';
import { actorBlockedBy } from '../blocks/predicate.ts';
import { db, type Queryable } from '../db/read.ts';
import { comments, posts } from '../db/tables/content.ts';
import type { Viewer } from './read.ts';

// The post rail's thread facts: when the thread last moved, from this server's copy. Bounded: one read of at most
// `commentScan` comments over the thread's own index range, so a large thread costs no more than that.

/** The most comments one read looks at; past it the last activity is unknown. */
export const commentScan = 1000;

export type ThreadFacts = {
  /** The newest live comment shown to the viewer, else the post itself; null when unknown (more comments than one read looks at). */
  lastActivityAt: string | null;
};

/**
 * The facts of the thread under `postId` for `viewer`, or null when there is no such post. The
 * caller asks only for a post it shows (not withheld, not gated). A comment counts when it is live
 * and not by someone the viewer blocks (directly or through their instance), as the thread shows it.
 */
export async function threadFacts(postId: Uuid, viewer: Viewer, q: Queryable = db()): Promise<ThreadFacts | null> {
  const shown = viewer ? sql`and not ${actorBlockedBy(viewer.actorId, sql`sample_comment.author_id`)}` : sql``;
  const [row] = await q.execute<{ published: number; scanned: number; latest: number | null }>(
    sql`with sample as (
      select sample_comment.published_at from ${comments} as sample_comment
      where sample_comment.post_id = ${postId}::uuid and sample_comment.deleted_at is null and sample_comment.removed_at is null ${shown}
      limit ${commentScan + 1}
    )
    select (extract(epoch from ${posts.publishedAt}) * 1000)::float8 as published,
      (select count(*) from sample)::int as scanned,
      (extract(epoch from (select max(published_at) from sample)) * 1000)::float8 as latest
    from ${posts} where ${posts.id} = ${postId}::uuid`,
  );
  if (!row) return null;
  return { lastActivityAt: row.scanned > commentScan ? null : new Date(Number(row.latest ?? row.published)).toISOString() };
}
