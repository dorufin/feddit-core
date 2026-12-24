import type { Uuid } from '@feddit-core/schema/ids';
import { eq, isNull, lte, sql, type SQL } from 'drizzle-orm';
import { freshModerator } from '../authz/roles.ts';
import { actors } from '../db/tables/actors.ts';
import { posts } from '../db/tables/content.ts';
import { communityModerators } from '../db/tables/moderation.ts';
import { communityRemovals } from '../moderation/tables.ts';
import type { Viewer } from '../posts/read.ts';
import { feedPredicates } from '../registry/feed-predicates.gen.ts';
import type { FeedName } from './input.ts';

// What a viewer may see in a list of posts: the feeds' own conditions, shared by every reader that lists or counts
// posts. Apart from feeds/read.ts, which reads views, so posts/read.ts can count by them.

export type FeedScope = { communityId: Uuid } | { authorId: Uuid };

export const msToInstant = (ms: number) => sql`('epoch'::timestamptz + ${ms}::bigint * interval '1 millisecond')`;

/**
 * The predicates every feed applies for this viewer, whatever else it asks: the registered
 * feedPredicates (the age gate, the viewer's blocks, peer controls). Part of `visible`; exported
 * for a count over posts whose community is already known to be open (the directory's).
 */
export function shownTo(viewer: Viewer): SQL[] {
  return feedPredicates.flatMap((predicate) => predicate.where(viewer && { actorId: viewer.actorId }) ?? []);
}

/**
 * What every feed shows: live posts of open communities, published by the page's clock, past the
 * predicates. `among` narrows it to those communities: Subscribed needs followedCommunities, and Home, while
 * admins choose what it shows, takes homeFeedCommunities (communitiesOf). Without it 'all' is every open
 * community, as the lists that share this rule but are not Home want it (a profile, the saved posts).
 */
export function visible(feed: FeedName, viewer: Viewer, asOf: number, scope?: FeedScope, among?: readonly Uuid[]): SQL[] {
  const conditions: SQL[] = [
    isNull(posts.deletedAt),
    isNull(posts.removedAt),
    lte(posts.publishedAt, msToInstant(asOf)),
    sql`exists (
      select 1 from ${actors} as open_community
      where open_community.id = ${posts.communityId} and open_community.kind = 'Group' and open_community.deleted_at is null
        ${feed === 'local' ? sql`and open_community.local` : sql``}
    )`,
    sql`not exists (select 1 from ${communityRemovals} where ${communityRemovals.communityId} = ${posts.communityId})`,
  ];
  if (viewer && feed === 'subscribed' && !among) throw new TypeError('visible: the Subscribed feed needs the followed communities');
  if (among) conditions.push(sql`${posts.communityId} = any(${sql.param(among)}::uuid[])`);
  if (viewer && feed === 'moderating')
    conditions.push(
      sql`exists (
        select 1 from ${communityModerators}
        where ${communityModerators.moderatorId} = ${viewer.actorId} and ${communityModerators.communityId} = ${posts.communityId} and ${freshModerator}
      )`,
    );
  if (scope) conditions.push('communityId' in scope ? eq(posts.communityId, scope.communityId) : eq(posts.authorId, scope.authorId));
  conditions.push(...shownTo(viewer));
  return conditions;
}
