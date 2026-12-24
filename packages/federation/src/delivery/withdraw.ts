import { siteBans } from '@feddit-core/core/bans/tables';
import { db as readDb, type Queryable } from '@feddit-core/core/db/read';
import { localInstance } from '@feddit-core/core/db/local-instance';
import { comments, posts } from '@feddit-core/core/db/tables/content';
import { activities } from '@feddit-core/core/db/tables/federation';
import { deliveries } from '@feddit-core/core/delivery/tables';
import { tx, type OpenTx } from '@feddit-core/core/tx/tx';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { JsonObject } from '../mapping/json.ts';
import type { Activity } from '../mapping/records.ts';
import { followersOf, LEMMY_CONTEXT, PUBLIC } from '../mapping/vocabulary.ts';
import { remove } from './activities.ts';
import { followerInboxes } from './followers.ts';
import { newActivityId, sendActivity } from './send.ts';
import { microblogSoftware } from './software.ts';
import { enqueueDeliveries } from './queue.ts';
import { actorRefs, mentionedBefore, type ActorRef } from './records.ts';

// Taking a post back from Mastodon-like followers. Mastodon ignores a group's Announce(Delete)
// as it ignores Announce(Create(Page)), so the boost of a post it was sent as Announce(Page)
// stays until the community undoes that very Announce, and the original status stays until its
// author deletes it (Mastodon looks a Delete up by the author, an Undo(Announce) by the booster).

export type Boost = { announceApId: string; inboxes: string[] };

/**
 * The community's Announce(Page) of `postApId` that no Undo has taken back yet, with the inboxes
 * its deliveries went to. Delivery rows are pruned 30 days after settling, so `inboxes` can be
 * empty for an old boost; the activity row stays.
 */
export async function boostsOf(db: Queryable, communityApId: string, postApId: string): Promise<Boost[]> {
  const announced = await db
    .select({ apId: activities.apId })
    .from(activities)
    .where(
      and(
        eq(activities.type, 'Announce'),
        eq(activities.local, true),
        eq(activities.actorApId, communityApId),
        eq(activities.objectApId, postApId),
      ),
    );
  if (announced.length === 0) return [];
  const undone = new Set(
    (
      await db
        .select({ announceApId: activities.objectApId })
        .from(activities)
        .where(
          and(
            eq(activities.type, 'Undo'),
            eq(activities.local, true),
            inArray(
              activities.objectApId,
              announced.map(({ apId }) => apId),
            ),
          ),
        )
    ).map(({ announceApId }) => announceApId),
  );
  const open = announced.map(({ apId }) => apId).filter((apId) => !undone.has(apId));
  if (open.length === 0) return [];
  const sent = await db
    .select({ announceApId: deliveries.activityApId, inbox: deliveries.inboxUrl })
    .from(deliveries)
    .where(inArray(deliveries.activityApId, open));
  return open.map((announceApId) => ({
    announceApId,
    inboxes: sent.filter((row) => row.announceApId === announceApId).map((row) => row.inbox),
  }));
}

/**
 * The community's Undo of an Announce(Page) it sent, as Mastodon's `undo.rb` reads it: the
 * Announce is embedded with its own id and actor, the object a bare IRI. Raw JSON, like
 * `announceText`: the mapping has no Undo of an Announce.
 */
export function undoAnnounce(id: string, communityApId: string, announceApId: string, postApId: string): JsonObject {
  const addressing = { to: [PUBLIC], cc: [followersOf(communityApId)] };
  return {
    '@context': LEMMY_CONTEXT,
    id,
    type: 'Undo',
    actor: communityApId,
    ...addressing,
    object: { id: announceApId, type: 'Announce', actor: communityApId, ...addressing, object: postApId },
  };
}

/**
 * Queues the Undo of each boost of `objectApId` in a local community, to the inboxes it went to
 * and to the Mastodon-like followers now (an instance that unfollowed since still gets it), and,
 * when a local person wrote it, that person's Delete to the same inboxes and to the Mastodon-like
 * servers it was sent to directly, for a mention or an answer. A comment is never boosted, so all
 * there is to take back is that direct copy. What was never boosted, or whose boosts were all
 * undone, and was sent to nobody there, queues nothing: a second removal event is a no-op.
 *
 * `announced` is the activity already announced to threadiverse followers for this withdrawal.
 * When it is the author's own Delete without a summary, it is reused as the Delete (one id for
 * everyone); a moderator's Delete carries a reason and is not.
 */
export async function withdrawBoosts(
  t: OpenTx,
  { origin, community, objectApId, announced }: { origin: string; community: ActorRef; objectApId: string; announced?: Activity },
): Promise<void> {
  const boosts = await boostsOf(t.db, community.apId, objectApId);
  // A Mastodon-like server that was sent it directly, for a person it names, holds the
  // status too: only the author's Delete takes it away.
  const mentioned = (await mentionedBefore(t.db, objectApId)).filter(({ shape }) => shape === 'page').map(({ inbox }) => inbox);
  if (boosts.length === 0 && mentioned.length === 0) return;
  const current = (await followerInboxes(t.db, community.id)).page;
  const everywhere = new Set(mentioned);
  for (const boost of boosts) {
    const id = newActivityId(origin);
    const wire = undoAnnounce(id, community.apId, boost.announceApId, objectApId);
    await t.db
      .insert(activities)
      .values({ apId: id, type: 'Undo', actorApId: community.apId, objectApId: boost.announceApId, local: true, raw: wire })
      .onConflictDoNothing();
    const inboxes = [...new Set([...boost.inboxes, ...current])];
    for (const inbox of inboxes) everywhere.add(inbox);
    await enqueueDeliveries(t, { activityApId: id, senderId: community.id, body: JSON.stringify(wire), inboxes });
  }
  const [post] = await t.db.select({ authorId: posts.authorId }).from(posts).where(eq(posts.apId, objectApId));
  const [comment] = post ? [] : await t.db.select({ authorId: comments.authorId }).from(comments).where(eq(comments.apId, objectApId));
  const authorId = post?.authorId ?? comment?.authorId;
  const author = authorId ? (await actorRefs(t.db, [authorId])).get(authorId) : undefined;
  if (!author?.local) return;
  const reuse = announced?.type === 'Delete' && announced.actorApId === author.apId && announced.reason === null;
  const base = { id: reuse ? announced.id : newActivityId(origin), actorApId: author.apId, communityApId: community.apId };
  await sendActivity(t, author, remove(base, objectApId), [...everywhere].sort());
}

/** How many of a banned member's removed posts and comments one ban event withdraws; the job takes the rest of a site ban's. */
export const BULK_WITHDRAWAL_CAP = 200;

export type RemovedContent = { apId: string; communityId: string };

/**
 * Whether a Mastodon-like server was sent `objectApId` directly, for a person it names (as
 * mentionedBefore reads it), and the Delete of its author, `authorId`, has not taken it back there.
 * Never for a remote author, whose Delete is not ours to send. The author is looked up once, not
 * for each object.
 */
const heldDirectly = (objectApId: SQL, authorId: string): SQL => sql`(
  exists (select 1 from actors where id = ${authorId} and local)
  and exists (
    select 1 from activities s
    join actors m on m.ap_id in (select jsonb_array_elements_text(s.raw -> 'cc'))
    join instances i on i.id = m.instance_id
    where s.local and s.type in ('Create', 'Update') and s.object_ap_id = ${objectApId}
      and jsonb_typeof(s.raw -> 'cc') = 'array'
      and m.kind <> 'Group' and not m.local and coalesce(m.shared_inbox_url, m.inbox_url) is not null
      and lower(i.software) in (${sql.join(
        microblogSoftware.map((name) => sql`${name}`),
        sql`, `,
      )})
  )
  and not exists (
    select 1 from activities d
    where d.type = 'Delete' and d.local and d.object_ap_id = ${objectApId}
      and d.actor_ap_id = (select ap_id from actors where id = ${authorId})
  ))`;

/**
 * The posts and comments of `authorId` that are removed here and that a Mastodon-like server still
 * holds, newest removal first: a post's boost no Undo has taken back, or, of a local author, a copy
 * sent directly for a mention or an answer that the author's Delete has not taken back
 * (withdrawBoosts stores that Delete, so it then leaves the query). At most `limit` of both together
 * (a ban with removeContent removes them without one event each), in `communityId` or, without it,
 * in every local community: only one that is ours and still there takes something back, and what is
 * elsewhere would come back every time.
 */
export async function removedStillHeld(
  db: Queryable,
  authorId: string,
  { communityId, limit = BULK_WITHDRAWAL_CAP }: { communityId?: string; limit?: number } = {},
): Promise<RemovedContent[]> {
  return db.execute<RemovedContent>(sql`
    select held.ap_id as "apId", held.community_id as "communityId"
    from (
      select p.ap_id, p.community_id, p.removed_at
      from posts p
      where p.author_id = ${authorId} and p.removed_at is not null
        and (exists (
          select 1 from activities a
          join actors g on g.ap_id = a.actor_ap_id and g.id = p.community_id
          where a.type = 'Announce' and a.local and a.object_ap_id = p.ap_id
            and not exists (select 1 from activities u where u.type = 'Undo' and u.local and u.object_ap_id = a.ap_id)
        ) or ${heldDirectly(sql`p.ap_id`, authorId)})
      union all
      select c.ap_id, p.community_id, c.removed_at
      from comments c
      join posts p on p.id = c.post_id
      where c.author_id = ${authorId} and c.removed_at is not null and ${heldDirectly(sql`c.ap_id`, authorId)}
    ) held
    join actors community on community.id = held.community_id and community.local and community.deleted_at is null
    ${communityId ? sql`where held.community_id = ${communityId}` : sql``}
    order by held.removed_at desc
    limit ${limit}`);
}

/** The advisory lock a transaction withdrawing `authorId`'s removed posts and comments holds (exported for the tests that hold it). */
export const withdrawalLock = (authorId: string): string => `withdrawal:${authorId}`;

/**
 * Withdraws one batch (BULK_WITHDRAWAL_CAP) of `authorId`'s removed posts and comments, in
 * `communityId` or every local community, inside `t`, and says how many it took. Null when
 * another transaction is withdrawing that person's right now: it then does nothing, so two never
 * send the same Undo or Delete twice. What is withdrawn leaves the query, so the next call takes
 * the next batch.
 */
export async function withdrawRemovedContent(
  t: OpenTx,
  { origin, authorId, communityId }: { origin: string; authorId: string; communityId?: string },
): Promise<number | null> {
  const [lock] = await t.db.execute<{ locked: boolean }>(
    sql`select pg_try_advisory_xact_lock(hashtextextended(${withdrawalLock(authorId)}, 0)) as locked`,
  );
  if (!lock?.locked) return null;
  const batch = await removedStillHeld(t.db, authorId, { communityId });
  const communities = await actorRefs(t.db, [...new Set(batch.map((removed) => removed.communityId))]);
  for (const { apId: objectApId, communityId: id } of batch) {
    const community = communities.get(id);
    if (community) await withdrawBoosts(t, { origin, community, objectApId });
  }
  return batch.length;
}

/** Withdrawal transactions that took something, at most, in one run of the withdrawal job. */
export const withdrawalBatchesPerRun = 25;

/**
 * The rest of each site ban with removeContent. The ban's event withdraws one batch in the outbox
 * transaction (relay/consumer.ts); this takes the person's remaining removed posts
 * and comments that are still held, one batch per transaction, until none is left. What is left is read from the data each time
 * (the site_bans row, and the boosts and copies nothing has taken back), so a run that stops
 * anywhere is resumed by the next. Returns how many posts and comments were withdrawn.
 */
export async function withdrawRemaining({
  signal,
  maxBatches = withdrawalBatchesPerRun,
}: { signal?: AbortSignal; maxBatches?: number } = {}): Promise<number> {
  const { origin } = await localInstance(readDb());
  const people = await readDb()
    .select({ actorId: siteBans.actorId })
    .from(siteBans)
    .where(eq(siteBans.removeContent, true))
    .orderBy(siteBans.createdAt);
  let batches = 0;
  let withdrawn = 0;
  for (const { actorId } of people) {
    for (;;) {
      if (batches >= maxBatches || signal?.aborted) return withdrawn;
      const taken = await tx((t) => withdrawRemovedContent(t, { origin, authorId: actorId }));
      // A person with nothing left, or whose content another transaction holds, costs no batch.
      if (!taken) break;
      batches++;
      withdrawn += taken;
      if (taken < BULK_WITHDRAWAL_CAP) break;
    }
  }
  return withdrawn;
}
