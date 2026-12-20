import { communityStandings } from '@feddit-core/core/communities/standing';
import type { Uuid } from '@feddit-core/schema/ids';
import type { FeedItem } from './items.ts';

/**
 * A page's rows with the viewer's standing with each row's community (the rows' Join reads it), from one query for
 * the page's communities. Signed out, the rows are returned as they are: no Join without a viewer.
 */
export async function withStandings<T extends FeedItem>(items: T[], actorId: Uuid | null): Promise<T[]> {
  if (!actorId || items.length === 0) return items;
  const standings = await communityStandings(
    actorId,
    items.map(({ post }) => post.community.id),
  );
  return items.map((item) => ({ ...item, standing: standings[item.post.community.id] ?? 'none' }));
}
