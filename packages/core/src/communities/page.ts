import type { Uuid } from '@feddit-core/schema/ids';
import type { ActorRef } from '@feddit-core/schema/views';
import { and, asc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { freshModerator } from '../authz/roles.ts';
import { blockOf } from '../blocks/predicate.ts';
import { db as readDb, type Queryable } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { posts } from '../db/tables/content.ts';
import { communityModerators } from '../db/tables/moderation.ts';
import { instances } from '../db/tables/instances.ts';
import { shownTo } from '../feeds/read.ts';
import { followState, type FollowState } from '../follows/read.ts';
import { ageDeclarations } from '../identity/tables.ts';
import type { SanitizeHooks } from '../markdown/sanitize.ts';
import { communityBans, communityRemovals } from '../moderation/tables.ts';
import type { Viewer } from '../posts/read.ts';
import { gateOf, shows, type Gate, type NsfwChoice } from './gate.ts';
import { actorRef, readCommunity, refColumns, type CommunityDetail } from './read.ts';

// What the community page needs beyond the shared detail (lane COMM): the local counts, where the
// community lives, when this copy was last refreshed, every moderator row with how far to trust
// it, and what the viewer may do. A fixed handful of queries, none per row.

/**
 * How a moderator row stands: `local` (appointed here), `fresh` (a remote row its origin
 * verified, not expired), `stale` (expired: it grants nothing until refreshed) or `unknown`
 * (a remote row never verified: it grants nothing).
 */
export type ModeratorState = 'local' | 'fresh' | 'stale' | 'unknown';

export type PageModerator = {
  actor: ActorRef;
  role: 'owner' | 'moderator';
  state: ModeratorState;
  /** When the origin last confirmed the row (remote), else null. */
  verifiedAt: string | null;
  /** When this copy first listed them. */
  since: string;
};

export type CommunityPage = CommunityDetail & {
  /**
   * The posts held on this instance that the community's feed lists for this viewer (live, the
   * age gate, the viewer's blocks, peer controls): a remote community's peer total is not stored.
   */
  postCount: number;
  /** When it was created at its home. */
  createdAt: string;
  /** When this copy of a remote community was last fetched from its home, else null. */
  fetchedAt: string | null;
  /** The community's server: the host of its handle. */
  home: string;
  moderators: PageModerator[];
  followState: FollowState;
  /** How the viewer blocks it: the community itself, or only its instance. */
  blocked: 'actor' | 'instance' | null;
  /** The viewer is banned from the community. */
  banned: boolean;
  /** The viewer may start a post here: not banned, and a restricted community admits only its staff. */
  canPost: boolean;
  /** The viewer is the community's owner or a moderator with a role that grants now, or a site admin. */
  canModerate: boolean;
};

function stateOf(row: { source: 'local' | 'remote'; verifiedAt: Date | null; expiresAt: Date | null }): ModeratorState {
  const expired = row.expiresAt !== null && row.expiresAt.getTime() <= Date.now();
  if (row.source === 'local') return expired ? 'stale' : 'local';
  if (!row.verifiedAt) return 'unknown';
  return expired ? 'stale' : 'fresh';
}

/**
 * A live community's `postCount`, over the posts its feed lists for this viewer. The feed's own open-community checks
 * (feeds/read.ts, `visible`) are left out, as in the directory's figures: the caller's row is a live community, and
 * they would cost a lookup per post.
 */
export const postCountOf = (communityId: Uuid, viewer: Viewer) =>
  sql<number>`(select count(*)::int from ${posts} where ${and(
    eq(posts.communityId, communityId),
    isNull(posts.deletedAt),
    isNull(posts.removedAt),
    lte(posts.publishedAt, new Date()),
    ...shownTo(viewer),
  )})`;

/** Every moderator row of a community, owners first, then in the order listed, with how far to trust each. */
export async function pageModerators(communityId: Uuid, q: Queryable): Promise<PageModerator[]> {
  const rows = await q
    .select({
      ...refColumns,
      role: communityModerators.role,
      source: communityModerators.source,
      verifiedAt: communityModerators.verifiedAt,
      expiresAt: communityModerators.expiresAt,
      since: communityModerators.createdAt,
    })
    .from(communityModerators)
    .innerJoin(actors, eq(actors.id, communityModerators.moderatorId))
    .innerJoin(instances, eq(instances.id, actors.instanceId))
    .where(and(eq(communityModerators.communityId, communityId), isNull(actors.deletedAt)))
    .orderBy(sql`${communityModerators.role} = 'owner' desc`, asc(communityModerators.createdAt), asc(actors.id));
  return rows.map((row) => ({
    actor: actorRef(row),
    role: row.role,
    state: stateOf(row),
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    since: row.since.toISOString(),
  }));
}

/** Whether the person is banned from the community now. */
export const bannedFrom = async (communityId: Uuid, actorId: Uuid, q: Queryable): Promise<boolean> =>
  (await bannedAmong(actorId, [communityId], q)).size > 0;

/** Which of `communityIds` ban the actor now, in one query (the composer's list of communities). */
export async function bannedAmong(actorId: Uuid, communityIds: readonly Uuid[], q: Queryable = readDb()): Promise<Set<Uuid>> {
  if (communityIds.length === 0) return new Set();
  const rows = await q
    .select({ communityId: communityBans.communityId })
    .from(communityBans)
    .where(
      and(
        inArray(communityBans.communityId, [...communityIds]),
        eq(communityBans.actorId, actorId),
        sql`(${communityBans.expiresAt} is null or ${communityBans.expiresAt} > now())`,
      ),
    );
  return new Set(rows.map(({ communityId }) => communityId));
}

/**
 * One community for its page, or null when it is unknown, deleted or removed. `hooks` is
 * readCommunity's (remote summaries); the viewer's own state needs the viewer.
 */
export async function readCommunityPage(
  key: { id: Uuid },
  viewer: Viewer,
  q: Queryable = readDb(),
  hooks: SanitizeHooks = {},
): Promise<CommunityPage | null> {
  const detail = await readCommunity(key, q, hooks);
  if (!detail) return null;
  const id = detail.actor.id;
  const [[extra], moderators, [own], banned, follow, blocked] = await Promise.all([
    q
      .select({
        home: instances.domain,
        fetchedAt: actors.fetchedAt,
        publishedAt: actors.publishedAt,
        createdAt: actors.createdAt,
        postCount: postCountOf(id, viewer),
      })
      .from(actors)
      .innerJoin(instances, eq(instances.id, actors.instanceId))
      .where(eq(actors.id, id)),
    pageModerators(id, q),
    viewer
      ? q
          .select({ role: communityModerators.role })
          .from(communityModerators)
          .where(and(eq(communityModerators.communityId, id), eq(communityModerators.moderatorId, viewer.actorId), freshModerator))
      : [],
    viewer ? bannedFrom(id, viewer.actorId, q) : false,
    viewer ? followState(viewer.actorId, id) : ('none' as const),
    viewer ? blockOf(q, viewer.actorId, id) : null,
  ]);
  if (!extra) return null;
  const canModerate = viewer?.siteRole === 'admin' || (own !== undefined && !banned);
  return {
    ...detail,
    postCount: extra.postCount,
    createdAt: (extra.publishedAt ?? extra.createdAt).toISOString(),
    fetchedAt: extra.fetchedAt?.toISOString() ?? null,
    home: extra.home,
    moderators,
    followState: follow,
    blocked,
    banned,
    canPost: !banned && (!detail.postingRestrictedToMods || canModerate),
    canModerate,
  };
}

/** Where the gate stands for a community page: the same four answers as a post's `Gate`. */
export type CommunityGate = Gate;

/**
 * The NSFW gate for a whole community page, decided before anything about the community is read
 * for the page: 'none' when it is not flagged (or the viewer declared 16+ and chose to show it),
 * null when there is no live community to gate (the page is a 404). `age` and `sign-in` hold
 * back everything, as `hidden` does for a declared viewer with Hide NSFW on.
 */
export async function communityGate(
  communityId: Uuid,
  viewer: Viewer,
  nsfw: NsfwChoice,
  q: Queryable = readDb(),
): Promise<CommunityGate | null> {
  const [row] = await q
    .select({ sensitive: actors.sensitive, nsfl: actors.nsfl })
    .from(actors)
    .where(
      and(
        eq(actors.id, communityId),
        eq(actors.kind, 'Group'),
        isNull(actors.deletedAt),
        sql`not exists (select 1 from ${communityRemovals} where ${communityRemovals.communityId} = ${actors.id})`,
      ),
    );
  if (!row) return null;
  const flagged = row.sensitive || row.nsfl;
  // The declaration is read only when it can matter.
  const declared =
    flagged && viewer
      ? (await q.select({ actorId: ageDeclarations.actorId }).from(ageDeclarations).where(eq(ageDeclarations.actorId, viewer.actorId)))
          .length > 0
      : false;
  return gateOf(flagged, viewer && { declared }, shows(nsfw, communityId));
}
