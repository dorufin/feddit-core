import type { Uuid } from '@feddit-core/schema/ids';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, type Queryable } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { follows } from '../db/tables/follows.ts';
import { communityBans } from '../moderation/tables.ts';

/**
 * Where a viewer stands with a community, as a list of posts needs it for its rows' Join: not in it, asked its home
 * server and waiting, in it, or banned from it (no Join at all).
 */
export type CommunityStanding = 'none' | 'pending' | 'joined' | 'banned';

/**
 * The viewer's standing with each of `communityIds` (a page's communities, each once), in one query: their follow
 * and whether a ban is in force. A community missing from the answer is one the viewer has no follow with.
 */
export async function communityStandings(
  actorId: Uuid,
  communityIds: readonly Uuid[],
  q: Queryable = db(),
): Promise<Record<Uuid, CommunityStanding>> {
  const ids = [...new Set(communityIds)];
  if (ids.length === 0) return {};
  const rows = await q
    .select({
      id: actors.id,
      state: follows.state,
      banned: sql<boolean>`exists (
        select 1 from ${communityBans}
        where ${communityBans.communityId} = ${actors.id} and ${communityBans.actorId} = ${actorId}
          and (${communityBans.expiresAt} is null or ${communityBans.expiresAt} > now())
      )`,
    })
    .from(actors)
    .leftJoin(follows, and(eq(follows.followeeId, actors.id), eq(follows.followerId, actorId)))
    .where(inArray(actors.id, ids));
  return Object.fromEntries(
    rows.map(({ id, state, banned }) => [
      id,
      banned ? 'banned' : state === 'accepted' ? 'joined' : state === 'pending' ? 'pending' : 'none',
    ]),
  );
}
