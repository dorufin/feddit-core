import type { ActorRef } from '@feddit-core/schema/views';
import { eq, sql } from 'drizzle-orm';
import { communityBlockedBy } from '../blocks/predicate.ts';
import { db as readDb, type Queryable } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { instances } from '../db/tables/instances.ts';
import { followState, type FollowState } from '../follows/read.ts';
import type { PostBody, PostPage, Viewer } from '../posts/read.ts';
import { bannedFrom, pageModerators, postCountOf, type PageModerator } from './page.ts';
import { actorRef, communityRulesOf, liveCommunity, refColumns, subscriberCount, type CommunityRule } from './read.ts';

// The community a post is in, for the aside beside the post and its comments' pages: what the community page's own
// aside says of it, from the same queries, without what only that page needs (its banner, languages, staff rights).

/** The community's details, or its name alone for a viewer who blocks it, itself or through its instance. */
export type CommunityAside =
  | { blocked: true; actor: ActorRef }
  | {
      blocked: false;
      actor: ActorRef;
      /** The sidebar's source: the web renderer takes Markdown through render, remote HTML through sanitize, never raw. */
      about: PostBody | null;
      /** The stored picture address, raw: a page loads it only through the renderer's image() (CommunityDetail.iconUrl). */
      iconUrl: string | null;
      subscribers: number;
      /** CommunityPage's: the posts its feed lists for this viewer. Null for a remote community, whose total only its home knows. */
      postCount: number | null;
      home: string;
      /** False when the community asks search engines to leave it and its posts out: their pages are then `noindex`. */
      indexable: boolean;
      rules: CommunityRule[];
      moderators: PageModerator[];
      /** The viewer's subscription, or null when they are banned from it and get no Join. */
      follow: FollowState | null;
    };

/**
 * The community of `post`, as readPost decided it for the same viewer: null behind the NSFW gate, where a page names
 * the community by its handle alone, and when the community is deleted or removed. A deleted or removed post is still
 * in its community, so its page keeps this. Three queries signed out, five signed in.
 */
export async function readCommunityAside(
  { gate, view }: Pick<PostPage, 'gate' | 'view'>,
  viewer: Viewer,
  q: Queryable = readDb(),
): Promise<CommunityAside | null> {
  return gate === 'none' ? communityAside(view.community, viewer, q) : null;
}

/** The same, for a community the caller already knows this viewer may see (the composer's, communities/start.ts). */
export async function communityAside(
  { id, local }: Pick<ActorRef, 'id' | 'local'>,
  viewer: Viewer,
  q: Queryable = readDb(),
): Promise<CommunityAside | null> {
  const [[row], rules, moderators, banned, follow] = await Promise.all([
    q
      .select({
        ...refColumns,
        postCount: local ? postCountOf(id, viewer) : sql<null>`null`,
        summaryMd: actors.summaryMd,
        summaryHtml: actors.summaryHtml,
        iconUrl: actors.iconUrl,
        indexable: actors.indexable,
        subscribers: subscriberCount,
        blocked: viewer ? sql<boolean>`${communityBlockedBy(viewer.actorId, actors)}` : sql<boolean>`false`,
      })
      .from(actors)
      .innerJoin(instances, eq(instances.id, actors.instanceId))
      .where(liveCommunity(eq(actors.id, id))),
    communityRulesOf(id, q),
    pageModerators(id, q),
    viewer ? bannedFrom(id, viewer.actorId, q) : false,
    viewer ? followState(viewer.actorId, id) : ('none' as const),
  ]);
  if (!row) return null;
  const actor = actorRef(row);
  if (row.blocked) return { blocked: true, actor };
  return {
    blocked: false,
    actor,
    about: row.summaryMd
      ? { kind: 'markdown', source: row.summaryMd }
      : row.summaryHtml
        ? { kind: 'html', html: row.summaryHtml, baseUrl: row.apId }
        : null,
    iconUrl: row.iconUrl,
    subscribers: row.subscribers,
    postCount: row.postCount,
    home: row.host,
    indexable: row.indexable,
    rules,
    moderators,
    follow: banned ? null : follow,
  };
}
