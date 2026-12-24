import { freshModerator } from '@feddit-core/core/authz/roles';
import { isRemoved } from '@feddit-core/core/communities/removal';
import type { Queryable } from '@feddit-core/core/db/read';
import { actors } from '@feddit-core/core/db/tables/actors';
import { comments, posts } from '@feddit-core/core/db/tables/content';
import { activities } from '@feddit-core/core/db/tables/federation';
import { follows } from '@feddit-core/core/db/tables/follows';
import { communityModerators } from '@feddit-core/core/db/tables/moderation';
import { commentPermalink, postPermalink } from '@feddit-core/core/posts/permalink';
import { Uuid } from '@feddit-core/schema/ids';
import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';
import { announce, create, page } from '../delivery/activities.ts';
import {
  actorPage,
  commentMentions,
  heldContent,
  loadCommentByApId,
  loadPost,
  loadPostByApId,
  localActorRecord,
  mentionsIn,
  withCc,
  withTags,
  type Mentions,
} from '../delivery/records.ts';
import { toWire } from '../mapping/document.ts';
import type { Json, JsonObject } from '../mapping/json.ts';
import { LEMMY_CONTEXT } from '../mapping/vocabulary.ts';

// The documents a local actor, post, comment or activity is served as. Built with the same
// mapping peers receive in deliveries (toWire), so what they fetch is what they were sent. Fedify
// serves none of it: its dispatchers compact the JSON-LD and take one actor path (issue 646).

/** A document and the status it is served with: 410 carries a Tombstone. */
export type Served = { status: 200 | 410; json: JsonObject };

/** Items an outbox lists, the newest posts. Lemmy and PieFed list 50 of theirs; peers read them to backfill. */
export const outboxLimit = 20;

const AS = 'https://www.w3.org/ns/activitystreams';
const collectionName = /^(.*)\/(followers|outbox|featured|moderators)$/;
const objectPath = /^\/ap\/(post|comment|activity)\/([0-9a-f-]{36})$/;
const pagePath = /^\/([uc])\/([^/]+)$/;
const contentPagePath = /^\/post\/([^/]+)(?:\/comments\/([^/]+))?$/;

type ActorRow = typeof actors.$inferSelect;

const withContext = (body: JsonObject): JsonObject => ({ '@context': LEMMY_CONTEXT, ...body });

async function actorByApId(db: Queryable, apId: string): Promise<ActorRow | null> {
  const [row] = await db
    .select()
    .from(actors)
    .where(and(eq(actors.apId, apId), eq(actors.local, true)));
  return row ?? null;
}

/**
 * The local actor a path names, or null. A path is the actor's stored ap_id, or the human page
 * of a Person (`/u/<name>`) or community (`/c/<name>`), which answers with the actor document
 * itself (PieFed's fetcher does not follow redirects). The page path is matched by name, so
 * `/u/alice` serves the actor whose id is `/ap/u.alice`.
 */
export async function localActorForPath(db: Queryable, origin: string, pathname: string): Promise<ActorRow | null> {
  const byId = await actorByApId(db, `${origin}${pathname}`);
  if (byId) return byId;
  const page = pagePath.exec(pathname);
  if (!page) return null;
  let name: string;
  try {
    name = decodeURIComponent(page[2]!);
  } catch {
    return null;
  }
  const [row] = await db
    .select()
    .from(actors)
    .where(
      and(
        eq(actors.local, true),
        eq(actors.kind, page[1] === 'u' ? 'Person' : 'Group'),
        sql`lower(${actors.name}) = ${name.toLowerCase()}`,
      ),
    );
  return row ?? null;
}

/**
 * A community a site admin removed is served to no one: not its document, its collections or its
 * WebFinger. The answer is a plain 404, never a 410, which peers read as deleted for good: it may
 * be restored.
 */
export const withheld = async (db: Queryable, actor: Pick<ActorRow, 'id' | 'kind'>): Promise<boolean> =>
  actor.kind === 'Group' && (await isRemoved(actor.id, db));

/** Whether `pathname` is the page of a local community that is withheld, whose 410 page a peer must not be given. */
export async function withheldPage(db: Queryable, origin: string, pathname: string): Promise<boolean> {
  const actor = await localActorForPath(db, origin, pathname);
  return actor !== null && withheld(db, actor);
}

/**
 * The path of the page a person reads for the post, comment, person or community of ours whose id is
 * `apId`, or null when we hold none. It says nothing of the state it is in: the page does. A path,
 * not an address, so a reader stays on the host they asked.
 */
export async function pageOf(db: Queryable, apId: string): Promise<string | null> {
  const [post] = await db
    .select({ id: posts.id })
    .from(posts)
    .where(and(eq(posts.apId, apId), eq(posts.local, true)));
  if (post) return postPermalink('', post.id);
  const [comment] = await db
    .select({ id: comments.id, postId: comments.postId })
    .from(comments)
    .where(and(eq(comments.apId, apId), eq(comments.local, true)));
  if (comment) return commentPermalink('', comment.postId, comment.id);
  const actor = await actorByApId(db, apId);
  return actor && actorPage(actor);
}

/**
 * What a server that asks for the page of a post or comment gets: of ours, what is served at its id;
 * of one from elsewhere, the id it has there, which is where it is served. 'withheld' where the page
 * is ours but there is nothing to tell a peer: only its community's removal hides it, or it is a
 * remote one we no longer show, whose id its page keeps back too. Null when no such page exists.
 */
export async function contentPageAnswer(
  db: Queryable,
  origin: string,
  pathname: string,
): Promise<Served | { location: string } | 'withheld' | null> {
  const [, postId, commentId] = contentPagePath.exec(pathname) ?? [];
  if (!Uuid.allows(postId) || (commentId !== undefined && !Uuid.allows(commentId))) return null;
  const [row] = commentId
    ? await db
        .select({ apId: comments.apId, local: comments.local })
        .from(comments)
        .where(and(eq(comments.id, commentId), eq(comments.postId, postId)))
    : await db.select({ apId: posts.apId, local: posts.local }).from(posts).where(eq(posts.id, postId));
  if (!row) return null;
  if (row.local) return (await objectDocument(db, origin, commentId ? 'comment' : 'post', row.apId)) ?? 'withheld';
  return (await heldContent(db, row.apId))?.servable ? { location: row.apId } : 'withheld';
}

/** The document at `pathname` of this server, or null when nothing local is served there. */
export async function localDocument(db: Queryable, origin: string, pathname: string): Promise<Served | null> {
  const object = objectPath.exec(pathname);
  if (object) return objectDocument(db, origin, object[1] as 'post' | 'comment' | 'activity', `${origin}${pathname}`);
  const collection = collectionName.exec(pathname);
  if (collection) {
    // The instance actor's collections sit at the root: /outbox is the "" prefix of its id.
    const actor = await actorByApId(db, `${origin}${collection[1] || '/'}`);
    return actor && !(await withheld(db, actor)) ? collectionDocument(db, origin, actor, collection[2]!, `${origin}${pathname}`) : null;
  }
  const actor = await localActorForPath(db, origin, pathname);
  if (!actor || (await withheld(db, actor))) return null;
  return { status: 200, json: toWire({ kind: 'actor', actor: await localActorRecord(db, origin, actor) }) };
}

function tombstone(id: string, formerType: string, deleted: Date | null): Served {
  return {
    status: 410,
    json: { '@context': AS, type: 'Tombstone', id, formerType, ...(deleted && { deleted: deleted.toISOString() }) },
  };
}

/** The activity types that carry a post or comment; a Delete or an Undo only names it, so it outlives it. */
const contentActivities: ReadonlySet<string> = new Set(['Create', 'Update', 'Announce']);
/** The object types peers send as posts and comments (the inbox reads the same four). */
const contentTypes: ReadonlySet<string> = new Set(['Page', 'Article', 'Video', 'Note']);

/** The id of the post or comment an activity carries, through Announce(Create(Page)) and the like; null when it carries none. */
function carriedContentId(activity: JsonObject): string | null {
  let node: Json | undefined = activity.object;
  while (typeof node === 'object' && node !== null && !Array.isArray(node)) {
    if (typeof node.type === 'string' && contentTypes.has(node.type) && typeof node.id === 'string') return node.id;
    node = node.object;
  }
  return null;
}

/**
 * A post or comment's wire document with its Mention tags and the `cc` of the remote people among
 * them, as the copy we delivered has them, so the document a peer fetches matches it.
 */
function withMentions<T extends JsonObject>(wire: T, { tags, people }: Mentions): T {
  return withCc(
    withTags(wire, tags),
    people.map((person) => person.apId),
  );
}

async function objectDocument(db: Queryable, origin: string, kind: 'post' | 'comment' | 'activity', apId: string): Promise<Served | null> {
  if (kind === 'activity') {
    const [row] = await db
      .select({ type: activities.type, raw: activities.raw })
      .from(activities)
      .where(and(eq(activities.apId, apId), eq(activities.local, true)));
    // A Flag names its reporter and their reason, for the moderators it was sent to only: never served.
    if (!row || row.type === 'Flag') return null;
    const stored = row.raw as JsonObject;
    // What a Create, Update or Announce carried is gone, never held or no longer shown: so is the
    // activity, as far as peers can fetch it. The community's Announce of a remote Page or Note is
    // a local activity too, so authorship does not matter here. What only a community's removal hides
    // may come back, so it is not there (404) rather than gone.
    const carried = contentActivities.has(row.type) ? carriedContentId(stored) : null;
    if (carried) {
      const content = await heldContent(db, carried);
      if (content?.byRemovalOnly) return null;
      if (!content?.servable) return tombstone(apId, row.type, content?.deletedAt ?? null);
    }
    return { status: 200, json: stored };
  }
  if (kind === 'post') {
    const loaded = await loadPostByApId(db, origin, apId);
    if (!loaded || loaded.byRemovalOnly) return null;
    if (!loaded.servable) return tombstone(apId, 'Page', loaded.deletedAt);
    return { status: 200, json: withMentions(toWire({ kind: 'post', post: loaded.record }), await mentionsIn(db, origin, loaded.bodyMd)) };
  }
  const loaded = await loadCommentByApId(db, origin, apId);
  if (!loaded || loaded.byRemovalOnly) return null;
  if (!loaded.servable) return tombstone(apId, 'Note', loaded.deletedAt);
  return {
    status: 200,
    json: withMentions(toWire({ kind: 'comment', comment: loaded.record }), await commentMentions(db, origin, loaded)),
  };
}

/**
 * One of an actor's collections. Only the URLs the actor advertises are served, so a
 * community's `/followers` exists but a Person's `/featured` does not.
 */
async function collectionDocument(db: Queryable, origin: string, actor: ActorRow, name: string, url: string): Promise<Served | null> {
  const record = await localActorRecord(db, origin, actor);
  const advertised = {
    followers: record.followersUrl,
    outbox: record.outboxUrl,
    featured: record.featuredUrl,
    moderators: record.moderatorsUrl,
  }[name];
  if (advertised !== url) return null;
  const json = await (async (): Promise<JsonObject> => {
    switch (name) {
      case 'followers': {
        // Lemmy reads only the count; the people are not listed.
        const [row] = await db
          .select({ total: count() })
          .from(follows)
          .where(and(eq(follows.followeeId, actor.id), eq(follows.state, 'accepted')));
        return { type: 'Collection', id: url, totalItems: row?.total ?? 0, items: [] };
      }
      case 'moderators': {
        const rows = await db
          .select({ apId: actors.apId })
          .from(communityModerators)
          .innerJoin(actors, eq(actors.id, communityModerators.moderatorId))
          .where(and(eq(communityModerators.communityId, actor.id), isNull(actors.deletedAt), freshModerator))
          .orderBy(desc(communityModerators.role), communityModerators.createdAt);
        return toWire({ kind: 'moderators', moderators: { apId: url, moderatorApIds: rows.map((row) => row.apId) } });
      }
      case 'featured':
        return { type: 'OrderedCollection', id: url, orderedItems: await pinnedPages(db, origin, actor) };
      default:
        return outboxCollection(db, origin, actor, url);
    }
  })();
  // toWire gives the moderators collection its @context; the rest get it here.
  return { status: 200, json: '@context' in json ? json : withContext(json) };
}

/** The community's pinned local posts as Pages, newest first (Lemmy lists the Pages themselves). */
async function pinnedPages(db: Queryable, origin: string, community: ActorRow): Promise<Json[]> {
  if (community.kind !== 'Group') return [];
  const rows = await db
    .select({ id: posts.id })
    .from(posts)
    .where(
      and(
        eq(posts.communityId, community.id),
        eq(posts.local, true),
        eq(posts.featuredCommunity, true),
        isNull(posts.deletedAt),
        isNull(posts.removedAt),
      ),
    )
    .orderBy(desc(posts.publishedAt));
  const pages: Json[] = [];
  for (const { id } of rows) {
    const loaded = await loadPost(db, origin, id);
    if (!loaded?.servable) continue;
    const { '@context': _context, ...wire } = toWire({ kind: 'post', post: loaded.record });
    pages.push(withMentions(wire, await mentionsIn(db, origin, loaded.bodyMd)));
  }
  return pages;
}

/**
 * A community's outbox: its Announce of the Create of each of its live local posts, newest first,
 * as FEP-1b12 has it and Lemmy and PieFed list theirs. Lemmy reads nothing else: one item that is no
 * Announce and it drops the whole list. Each is rebuilt from the post as it is now under the id and
 * author of the Create we stored, so an edit shows and nothing deleted or removed lingers. The
 * Announce's id is the Create's with a fragment: the one we sent is stored only when somebody
 * followed the community, and an id must be the same each time the list is read. Fetched, it gives
 * the Create. Empty for a community that is deleted (a removed one is not served at all). A Person's
 * or the instance actor's is empty; their posts are read in their communities.
 */
async function outboxCollection(db: Queryable, origin: string, actor: ActorRow, url: string): Promise<JsonObject> {
  const empty: JsonObject = { type: 'OrderedCollection', id: url, totalItems: 0, orderedItems: [] };
  if (actor.kind !== 'Group' || actor.deletedAt) return empty;
  const live = and(
    eq(activities.type, 'Create'),
    eq(activities.local, true),
    eq(posts.communityId, actor.id),
    isNull(posts.deletedAt),
    isNull(posts.removedAt),
  );
  const [row] = await db.select({ total: count() }).from(activities).innerJoin(posts, eq(posts.apId, activities.objectApId)).where(live);
  const rows = await db
    .select({ id: activities.apId, actorApId: activities.actorApId, postId: posts.id })
    .from(activities)
    .innerJoin(posts, eq(posts.apId, activities.objectApId))
    .where(live)
    .orderBy(desc(activities.createdAt))
    .limit(outboxLimit);
  const items: Json[] = [];
  for (const { id, actorApId, postId } of rows) {
    const loaded = await loadPost(db, origin, postId);
    if (!loaded?.servable) continue;
    const activity = announce(
      { id: `${id}#announce`, actorApId: actor.apId, communityApId: actor.apId },
      create({ id, actorApId, communityApId: actor.apId }, page(loaded.record)),
    );
    const { '@context': _context, ...wire } = toWire({ kind: 'activity', activity });
    items.push(withMentions(wire, await mentionsIn(db, origin, loaded.bodyMd)));
  }
  return { type: 'OrderedCollection', id: url, totalItems: row?.total ?? 0, orderedItems: items };
}
