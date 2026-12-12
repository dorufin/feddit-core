import type { SyndicationSubject } from '@feddit-core/core/feeds/syndication';

// Finished feed documents in this process's memory for a short while, so a burst of readers and
// their 304s costs one read and one render (answer.ts). Only found feeds are kept: an unknown
// address is read again each time and never takes a place. Pure apart from the clock it is given.

export type CachedFeed = { xml: string; etag: string };

/**
 * The subject a feed address names, as a key that needs no database: every spelling the reads
 * resolve to the same community or person gives the same key, so another form of an address makes
 * no new entry (a query string never reaches it). A community's name and host match in any case
 * (findCommunityId); a person's host does, and a local person's name too (one local name per case,
 * actors_local_name_unique), but two remote names may differ only in case (readProfile), so theirs
 * keeps its case. A host that is this instance's own is the local form.
 */
export function subjectKey(subject: SyndicationSubject, localHost: string): string {
  if (subject.kind === 'home' || subject.kind === 'local') return subject.kind;
  // readProfile takes one leading @; findCommunityId takes none, so `@news` stays a different (unknown) address.
  const handle = subject.kind === 'person' && subject.handle.startsWith('@') ? subject.handle.slice(1) : subject.handle;
  const at = handle.lastIndexOf('@');
  const name = at < 0 ? handle : handle.slice(0, at);
  const host = at < 0 ? null : handle.slice(at + 1).toLowerCase();
  // A name with an @ of its own names nothing; it keeps its host, so it never shares a found subject's key.
  const local = host === null || (host === localHost.toLowerCase() && !name.includes('@'));
  const key = subject.kind === 'community' || local ? name.toLowerCase() : name;
  return `${subject.kind}:${local ? key : `${key}@${host}`}`;
}

/**
 * A map of documents that forgets each after `lifetimeMs` and, past `maxCharacters` in all, the
 * oldest first. A lifetime of 0 keeps nothing.
 */
export function feedCache({
  lifetimeMs,
  maxCharacters,
  now = Date.now,
}: {
  lifetimeMs: number;
  maxCharacters: number;
  now?: () => number;
}) {
  const entries = new Map<string, CachedFeed & { until: number }>();
  let characters = 0;
  const forget = (key: string) => {
    const entry = entries.get(key);
    if (!entry) return;
    characters -= entry.xml.length;
    entries.delete(key);
  };
  return {
    get(key: string): CachedFeed | undefined {
      const entry = entries.get(key);
      if (entry && entry.until > now()) return { xml: entry.xml, etag: entry.etag };
      forget(key);
      return undefined;
    },
    set(key: string, feed: CachedFeed): void {
      forget(key);
      if (lifetimeMs <= 0 || feed.xml.length > maxCharacters) return;
      entries.set(key, { ...feed, until: now() + lifetimeMs });
      characters += feed.xml.length;
      // A Map iterates in insertion order, so the first key is the oldest.
      for (const oldest of entries.keys()) {
        if (characters <= maxCharacters) break;
        forget(oldest);
      }
    },
    get size() {
      return entries.size;
    },
  };
}
