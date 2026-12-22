import type { Uuid } from '@feddit-core/schema/ids';
import { and, eq, isNull } from 'drizzle-orm';
import type { Queryable } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { readSetting } from '../settings/read.ts';
import { homeCommunities } from './tables.ts';

/**
 * The communities Home lists while admins choose them (`home.shows` is `chosen`): every one on this site and
 * the remote ones on Home. Undefined while Home shows everything. A removed or deleted one may be among them;
 * the feed leaves its posts out as it always does.
 */
export async function homeFeedCommunities(q: Queryable): Promise<Uuid[] | undefined> {
  if ((await readSetting('home.shows', q)) === 'everything') return undefined;
  const rows = await q
    .select({ id: actors.id })
    .from(actors)
    .where(and(eq(actors.local, true), eq(actors.kind, 'Group'), isNull(actors.deletedAt)))
    .unionAll(q.select({ id: homeCommunities.communityId }).from(homeCommunities));
  return rows.map(({ id }) => id);
}
