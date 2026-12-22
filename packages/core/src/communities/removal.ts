import type { ActingPrincipal, Principal } from '@feddit-core/schema/authz';
import type { Uuid } from '@feddit-core/schema/ids';
import type { ActorRef } from '@feddit-core/schema/views';
import { type } from 'arktype';
import { and, count, eq, inArray, isNull } from 'drizzle-orm';
import { adminReader } from '../authz/admin-read.ts';
import { authorize } from '../authz/authorize.ts';
import { communityState } from '../authz/state.ts';
import { db as readDb, type Queryable } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { posts } from '../db/tables/content.ts';
import { follows } from '../db/tables/follows.ts';
import { instances } from '../db/tables/instances.ts';
import { joinAsSite } from '../home/service.ts';
import { homeCommunities } from '../home/tables.ts';
import { refusedAsResult, type Result } from '../identity/result.ts';
import { locked, vanished } from '../moderation/shared.ts';
import { communityRemovals } from '../moderation/tables.ts';
import { labelActors } from '../modlog/describe.ts';
import { writeModlog } from '../modlog/write.ts';
import { storable } from '../storable.ts';
import { defineMutation } from '../tx/mutation.ts';
import { Refused } from '../tx/refused.ts';
import { actorRef, refColumns } from './read.ts';

// A site admin removes one community from this site, local or remote, and restores it. The
// community_removals row is the removal: every read and policy here asks for it, so nothing is
// erased and deleting the row brings everything back, but for the follows, which end with it.

/** Whether a site admin removed this community from the site. */
export async function isRemoved(communityId: Uuid, q: Queryable = readDb()): Promise<boolean> {
  const rows = await q
    .select({ id: communityRemovals.communityId })
    .from(communityRemovals)
    .where(eq(communityRemovals.communityId, communityId));
  return rows.length > 0;
}

/** How many people here follow the community, accepted or still pending: whose follow its removal ends. */
export async function followersHere(communityId: Uuid, q: Queryable = readDb()): Promise<number> {
  const [row] = await q
    .select({ n: count() })
    .from(follows)
    .innerJoin(actors, eq(actors.id, follows.followerId))
    .where(and(eq(follows.followeeId, communityId), eq(actors.local, true)));
  return row?.n ?? 0;
}

/** What a removal takes: why, for the site's admins only. */
export const RemovalInput = type({ 'reason?': storable.and('string <= 10000').or('null') });
export type RemovalInput = typeof RemovalInput.infer;

/**
 * Removes the community. In one transaction: the removal row; the end of every follow of it by
 * someone here, accepted or still pending, each as a leave of theirs (`by: 'follower'`), so
 * federation sends the Undo(Follow) an ordinary leave sends; and a public modlog row that says
 * it was removed and not why. Followers on other servers of a community here are kept: they are
 * sent nothing while it is removed, and its restoration finds them again.
 */
export const removeCommunity = defineMutation({
  action: 'community.remove',
  emits: ['community.removed', 'follow.removed'],
  recheck: true,
  async run(t, grant, input: RemovalInput) {
    const { reason = null } = RemovalInput.assert(input);
    const { communityId } = grant.subject;
    const community = await communityState(locked(t.db), communityId);
    if (!community) throw vanished(`community ${communityId}`);
    await t.db.insert(communityRemovals).values({ communityId, reason, removedBy: grant.actorId });
    const ended = await t.db
      .delete(follows)
      .where(
        and(
          eq(follows.followeeId, communityId),
          inArray(follows.followerId, t.db.select({ id: actors.id }).from(actors).where(eq(actors.local, true))),
        ),
      )
      .returning({ id: follows.id, apId: follows.apId, followerId: follows.followerId });
    for (const follow of ended) {
      await t.emit({
        type: 'follow.removed',
        v: 1,
        followId: follow.id,
        apId: follow.apId ?? '',
        followerId: follow.followerId,
        followeeId: communityId,
        followerLocal: true,
        followeeLocal: community.local,
        by: 'follower',
      });
    }
    const modlogId = await writeModlog(t.db, grant, { community, target: null, reason: null });
    await t.emit({ type: 'community.removed', v: 1, communityId, adminId: grant.actorId, modlogId, removed: true });
    return { modlogId, unfollowed: ended.length };
  },
});

/**
 * Restores a removed community: its row goes and a public modlog row says so. Members who had joined it join
 * again; the site account asks to at once for one that is on Home, so its posts arrive.
 */
export const restoreCommunity = defineMutation({
  action: 'community.restore',
  emits: ['community.removed', 'follow.requested', 'follow.accepted'],
  recheck: true,
  async run(t, grant, _input: void) {
    const { communityId } = grant.subject;
    const community = await communityState(locked(t.db), communityId);
    if (!community) throw vanished(`community ${communityId}`);
    await t.db.delete(communityRemovals).where(eq(communityRemovals.communityId, communityId));
    const [onHome] = await t.db
      .select({ id: homeCommunities.communityId })
      .from(homeCommunities)
      .where(eq(homeCommunities.communityId, communityId));
    if (onHome) {
      try {
        await joinAsSite(t, 'community.restore', communityId);
      } catch (error) {
        // No site account, or one that may not join: refused before anything is written, and it is restored all the same.
        if (!(error instanceof Refused)) throw error;
      }
    }
    const modlogId = await writeModlog(t.db, grant, { community, target: null, reason: null });
    await t.emit({ type: 'community.removed', v: 1, communityId, adminId: grant.actorId, modlogId, removed: false });
    return { modlogId };
  },
});

/** community.remove for web and the API. A blank reason is none; one too long or not storable is `community.invalid`. */
export async function removeCommunityAs(
  principal: Principal,
  communityId: Uuid,
  input: { reason?: string | null } = {},
): Promise<Result<{ modlogId: Uuid; unfollowed: number }>> {
  const decision = await authorize('community.remove', principal, { communityId });
  if (!decision.ok) return decision;
  const valid = RemovalInput({ reason: input.reason?.trim() || null });
  if (valid instanceof type.errors) return { ok: false, reason: 'community.invalid' };
  return refusedAsResult(() => removeCommunity(decision.grant, valid));
}

/** community.restore for web and the API. */
export async function restoreCommunityAs(principal: Principal, communityId: Uuid): Promise<Result<{ modlogId: Uuid }>> {
  const decision = await authorize('community.restore', principal, { communityId });
  if (!decision.ok) return decision;
  return refusedAsResult(() => restoreCommunity(decision.grant));
}

/** What a site admin is told of a removal besides that it happened. */
export type RemovalDetails = {
  community: ActorRef;
  reason: string | null;
  /** The admin who removed it, as the modlog names them; null once their account's row is gone. */
  by: string | null;
  at: string;
};

/**
 * The removal of a community, or of the one a post is in, for the page in its place; null when it
 * is not removed (or was deleted since, which reads as not there). `details` are read for a site
 * admin with two-factor alone: anyone else is told only that it was removed.
 */
export async function readRemoval(
  of: { communityId: Uuid } | { postId: Uuid },
  viewer: ActingPrincipal | null,
  q: Queryable = readDb(),
): Promise<{ details: RemovalDetails | null } | null> {
  const [row] = await q
    .select({
      ...refColumns,
      reason: communityRemovals.reason,
      removedBy: communityRemovals.removedBy,
      removedAt: communityRemovals.removedAt,
    })
    .from(communityRemovals)
    .innerJoin(actors, eq(actors.id, communityRemovals.communityId))
    .innerJoin(instances, eq(instances.id, actors.instanceId))
    .where(
      and(
        isNull(actors.deletedAt),
        'communityId' in of
          ? eq(actors.id, of.communityId)
          : inArray(actors.id, q.select({ id: posts.communityId }).from(posts).where(eq(posts.id, of.postId))),
      ),
    );
  if (!row) return null;
  if (!(await adminReader(viewer, q)).ok) return { details: null };
  const by = row.removedBy ? (await labelActors([row.removedBy], q)).get(row.removedBy)?.handle : undefined;
  return { details: { community: actorRef(row), reason: row.reason, by: by ?? null, at: row.removedAt.toISOString() } };
}
