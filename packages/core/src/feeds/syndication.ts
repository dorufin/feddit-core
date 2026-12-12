import type { Uuid } from '@feddit-core/schema/ids';
import type { ActorRef } from '@feddit-core/schema/views';
import { siteBanned } from '../authz/principal.ts';
import { hideNsfw } from '../communities/gate.ts';
import { communityGate } from '../communities/page.ts';
import { findCommunityId, readCommunity } from '../communities/read.ts';
import { db, type Queryable } from '../db/read.ts';
import { postPages, type PostPage } from '../posts/read.ts';
import { readProfile } from '../profiles/read.ts';
import { readFeedRows, type FeedScope } from './read.ts';

// What a feed's Atom document lists (web: routes/-atom): the newest posts of Home, Local, a
// community or a person, as a signed-out visitor sees them, whoever asks. Every decision is an
// existing read's, with no viewer: the subject as its page decides it (communityGate and
// readCommunity, readProfile), the rows as the feed decides them (readFeedRows, Hide NSFW on,
// so a flagged post is left out rather than covered), and each post's words as its own page
// decides them (postPages). It all runs in one read-only snapshot.

/** How many entries a feed's document holds: a fixed number, newest first, with no sort and no paging. */
export const syndicationSize = 30;

export type SyndicationSubject =
  { kind: 'home' } | { kind: 'local' } | { kind: 'community'; handle: string } | { kind: 'person'; handle: string };

export type Syndication = {
  /** The community or the person the feed is about; null for Home and Local. */
  actor: ActorRef | null;
  /** Shown posts only, each with its body (null when it has none), newest first. */
  posts: PostPage[];
};

/** The feed's own scope: null when its page would not be shown to a signed-out visitor. */
async function subjectOf(subject: SyndicationSubject, q: Queryable): Promise<{ actor: ActorRef | null; scope?: FeedScope } | null> {
  switch (subject.kind) {
    case 'home':
    case 'local':
      return { actor: null };
    case 'community': {
      // As the community page decides: unknown, deleted or removed is missing, and a flagged one is a gate.
      const id = await findCommunityId(subject.handle, q);
      if (!id || (await communityGate(id, null, hideNsfw, q)) !== 'none') return null;
      const community = await readCommunity({ id }, q);
      return community && { actor: community.actor, scope: { communityId: id } };
    }
    case 'person': {
      const profile = await readProfile(subject.handle, null, q, hideNsfw);
      if (!profile || profile.state === 'deleted' || !(await personHasFeed(profile.actor.id, q))) return null;
      return { actor: profile.actor, scope: { authorId: profile.actor.id } };
    }
  }
}

/** Whether a live person has a feed: not while a site ban is in force. The profile page asks before it links to one. */
export async function personHasFeed(actorId: Uuid, q: Queryable = db()): Promise<boolean> {
  return !(await siteBanned(q, actorId));
}

/** A feed's entries, or null when it has none to give (its page would answer 404 or a gate). */
export function readSyndication(subject: SyndicationSubject): Promise<Syndication | null> {
  return db().transaction(
    async (q) => {
      const found = await subjectOf(subject, q);
      if (!found) return null;
      const rows = await readFeedRows(
        { feed: subject.kind === 'local' ? 'local' : 'all', sort: 'new', limit: syndicationSize, scope: found.scope, nsfw: hideNsfw },
        null,
        q,
      );
      const pages = rows.items.length === 0 ? [] : await postPages(rows.items, null, q, hideNsfw);
      // A post its page would withhold (it carries no address then) is no entry.
      return { actor: found.actor, posts: pages.filter(({ view }) => view.permalink !== undefined) };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}
