import type { ActingPrincipal } from '@feddit-core/schema/authz';
import type { Uuid } from '@feddit-core/schema/ids';
import type { ActorRef } from '@feddit-core/schema/views';
import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { adminReader } from '../authz/admin-read.ts';
import { db, type Queryable } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { posts } from '../db/tables/content.ts';
import { follows } from '../db/tables/follows.ts';
import { instances } from '../db/tables/instances.ts';
import { actorRef } from '../directory/ref.ts';
import type { Result } from '../identity/result.ts';
import { communityRemovals } from '../moderation/tables.ts';
import { labelActors } from '../modlog/describe.ts';
import { siteAccountId } from './site-account.ts';
import { homeCommunities } from './tables.ts';

// The admins' list of the communities this site knows: who has joined each here, whether it is on Home
// and whether the site itself has joined it.

/** all leaves out the removed ones; home and off (remote, not on Home) share the rest between them. */
export const communityShows = ['all', 'home', 'off', 'removed'] as const;
export type CommunityShow = (typeof communityShows)[number];

export type AdminCommunity = {
  actor: ActorRef;
  /** The raw icon address, null when it has none: a page passes it through the renderer's `image()`. */
  iconUrl: string | null;
  /** On this site, or put on Home by an admin. It says what is chosen, whatever `home.shows` is now. */
  onHome: boolean;
  /** People here who joined, the site account not among them. */
  members: number;
  lastPostAt: string | null;
  /** Whether the site account has joined: `waiting` until the community's server accepts. */
  joinedBySite: 'yes' | 'waiting' | 'no';
  /** When it asked, while it waits. */
  askedAt: string | null;
  removed: boolean;
  /** Why, by whom (their handle, null once their account is gone) and when; null while it is not removed. */
  removal: { reason: string | null; by: string | null; at: string } | null;
};

/** How many each show holds; `local` is how many of `home` are on this site, which is all of those. */
export type CommunityCounts = Record<CommunityShow | 'local', number>;
/** The last row of the page before: the order is most members first, then name, then id. */
export type CommunityPosition = { members: number; id: Uuid };

const onHome = sql<boolean>`(${actors.local} or ${homeCommunities.communityId} is not null)`;
const removed = sql<boolean>`(${communityRemovals.communityId} is not null)`;
const like = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

const showing: Record<CommunityShow, SQL> = {
  all: sql`not ${removed}`,
  home: sql`(${onHome} and not ${removed})`,
  off: sql`(not ${onHome} and not ${removed})`,
  removed,
};

/**
 * A page of the communities (`limit + 1` rows, so the caller knows whether more follow) and, with the first page
 * alone, how many each of the four shows holds under the same search; for an admin only (adminReader). `q` is part of a name, a title or
 * a `name@host`. A deleted community is in none.
 */
export async function pageAdminCommunities(
  viewer: ActingPrincipal | null,
  page: { q?: string; show?: CommunityShow; after?: CommunityPosition | null; limit: number },
  q: Queryable = db(),
): Promise<Result<{ communities: AdminCommunity[]; counts: CommunityCounts | null }>> {
  const allowed = await adminReader(viewer, q);
  if (!allowed.ok) return allowed;
  const term = page.q?.trim().replace(/^!/, '') ?? '';
  const matched = and(
    eq(actors.kind, 'Group'),
    isNull(actors.deletedAt),
    term === ''
      ? undefined
      : sql`(${actors.name} || '@' || ${instances.domain} ilike ${like(term)} escape '\\' or ${actors.displayName} ilike ${like(term)} escape '\\')`,
  );
  const { after } = page;
  const members = sql<number>`coalesce("members"."n", 0)`;
  const [communities, counts] = await Promise.all([
    communityRows(
      q,
      and(
        matched,
        showing[page.show ?? 'all'],
        after
          ? sql`(${members} < ${after.members} or (${members} = ${after.members} and (lower(${actors.name}), ${actors.id}) > ((select lower(name) from actors where id = ${after.id}::uuid), ${after.id}::uuid)))`
          : undefined,
      ),
      page.limit + 1,
    ),
    // Counting reads every community, so only the first page does it.
    after ? null : countCommunities(q, matched),
  ]);
  return { ok: true, communities, counts };
}

/** The counts with no search, for a page that shows a search and still says what a change comes to; for an admin only (adminReader). */
export async function countAdminCommunities(
  viewer: ActingPrincipal | null,
  q: Queryable = db(),
): Promise<Result<{ counts: CommunityCounts }>> {
  const allowed = await adminReader(viewer, q);
  if (!allowed.ok) return allowed;
  return { ok: true, counts: await countCommunities(q, and(eq(actors.kind, 'Group'), isNull(actors.deletedAt))) };
}

async function countCommunities(q: Queryable, where: SQL | undefined): Promise<CommunityCounts> {
  const [counts] = await q
    .select({
      all: sql<number>`(count(*) filter (where ${showing.all}))::int`,
      home: sql<number>`(count(*) filter (where ${showing.home}))::int`,
      off: sql<number>`(count(*) filter (where ${showing.off}))::int`,
      removed: sql<number>`(count(*) filter (where ${showing.removed}))::int`,
      local: sql<number>`(count(*) filter (where ${actors.local} and not ${removed}))::int`,
    })
    .from(actors)
    .innerJoin(instances, eq(instances.id, actors.instanceId))
    .leftJoin(homeCommunities, eq(homeCommunities.communityId, actors.id))
    .leftJoin(communityRemovals, eq(communityRemovals.communityId, actors.id))
    .where(where);
  return counts!;
}

/** One community as the list has it, null when it is none or deleted; for an admin only (adminReader). */
export async function readAdminCommunity(
  viewer: ActingPrincipal | null,
  communityId: Uuid,
  q: Queryable = db(),
): Promise<Result<{ community: AdminCommunity | null }>> {
  const allowed = await adminReader(viewer, q);
  if (!allowed.ok) return allowed;
  const [community] = await communityRows(q, and(eq(actors.id, communityId), eq(actors.kind, 'Group'), isNull(actors.deletedAt)), 1);
  return { ok: true, community: community ?? null };
}

async function communityRows(q: Queryable, where: SQL | undefined, limit: number): Promise<AdminCommunity[]> {
  const site = await siteAccountId(q);
  // One pass over the follows of people here, whatever the page: the order needs every count.
  const members = q
    .select({ id: follows.followeeId, n: sql<number>`count(*)::int`.as('n') })
    .from(follows)
    .innerJoin(sql`${actors} as follower`, sql`follower.id = ${follows.followerId} and follower.local`)
    .where(and(eq(follows.state, 'accepted'), site ? sql`${follows.followerId} <> ${site}::uuid` : undefined))
    .groupBy(follows.followeeId)
    .as('members');
  const n = sql<number>`coalesce(${members.n}, 0)`;
  const rows = await q
    .select({
      id: actors.id,
      apId: actors.apId,
      kind: actors.kind,
      name: actors.name,
      displayName: actors.displayName,
      local: actors.local,
      host: instances.domain,
      iconUrl: actors.iconUrl,
      onHome,
      removed,
      reason: communityRemovals.reason,
      removedBy: communityRemovals.removedBy,
      removedAt: communityRemovals.removedAt,
      members: n,
    })
    .from(actors)
    .innerJoin(instances, eq(instances.id, actors.instanceId))
    .leftJoin(members, eq(members.id, actors.id))
    .leftJoin(homeCommunities, eq(homeCommunities.communityId, actors.id))
    .leftJoin(communityRemovals, eq(communityRemovals.communityId, actors.id))
    .where(where)
    .orderBy(sql`${n} desc`, sql`lower(${actors.name})`, actors.id)
    .limit(limit);
  if (rows.length === 0) return [];
  const ids = rows.map(({ id }) => id);
  const [last, joins, admins] = await Promise.all([
    // The newest live post of each, from its own end of posts_community_published.
    q.execute<{ id: Uuid; at: Date | string | null }>(sql`
      select c.id, (
        select ${posts.publishedAt} from ${posts}
        where ${posts.communityId} = c.id and ${posts.deletedAt} is null and ${posts.removedAt} is null
        order by ${posts.publishedAt} desc nulls last limit 1
      ) as at
      from unnest(${sql.param(ids)}::uuid[]) as c(id)`),
    site
      ? q
          .select({ id: follows.followeeId, state: follows.state, createdAt: follows.createdAt })
          .from(follows)
          .where(and(eq(follows.followerId, site), inArray(follows.followeeId, ids)))
      : [],
    labelActors([...new Set(rows.flatMap(({ removedBy }) => removedBy ?? []))], q),
  ]);
  const lastAt = new Map(last.map(({ id, at }) => [id, at === null ? null : new Date(at).toISOString()]));
  const joined = new Map(joins.map((row) => [row.id, row]));
  return rows.map((row) => {
    const join = joined.get(row.id);
    const waiting = join?.state === 'pending';
    return {
      actor: actorRef(row),
      iconUrl: row.iconUrl,
      onHome: row.onHome,
      members: row.members,
      lastPostAt: lastAt.get(row.id) ?? null,
      joinedBySite: !join ? 'no' : waiting ? 'waiting' : 'yes',
      askedAt: waiting ? join.createdAt.toISOString() : null,
      removed: row.removed,
      removal: row.removedAt && {
        reason: row.reason,
        by: (row.removedBy && admins.get(row.removedBy)?.handle) ?? null,
        at: row.removedAt.toISOString(),
      },
    };
  });
}
