import { type } from 'arktype';
import { pageNames } from '../../../shell/browser-names.ts';

// Posts not sent yet, kept in this browser: each its own entry, so several can be for one community and two tabs never
// write over each other's. Nothing goes to the server. A browser can be shared, so an entry is keyed by the person's
// actor id, and drafts from before that are never read and are removed. Every read and write is guarded: storage can be
// blocked or full, and the composer works without it.

const Stored = type({
  community: type({ id: 'string', name: 'string | null' }).or('null'),
  title: 'string',
  /** The attached link, or what stood in the Link field. */
  url: 'string',
  body: 'string',
  nsfw: 'boolean',
  savedAt: 'string | null',
  /** Left by Browse all communities: the next Create post opens with it. */
  'reopen?': 'boolean',
});

/** What a draft keeps of a post. Its picture is not kept. */
export type DraftPost = Omit<typeof Stored.infer, 'savedAt' | 'reopen'>;
export type Draft = DraftPost & {
  id: string;
  /** When it was saved; null for one from before that was kept. */
  savedAt: string | null;
};

/** A draft as this form last read or wrote it: another tab may have changed it since (`stillHeld`). */
export type Held = { id: string; raw: string };

const own = (actorId: string) => `${pageNames().draft}${actorId}:`;
const key = (actorId: string, id: string) => `${own(actorId)}draft-${id}`;

const read = (name: string): string | null => {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
};
const write = (name: string, value: string): boolean => {
  try {
    localStorage.setItem(name, value);
    return true;
  } catch {
    return false;
  }
};
const remove = (name: string): void => {
  try {
    localStorage.removeItem(name);
  } catch {
    // Nothing to remove if storage is out of reach.
  }
};
/** The names of everything kept that starts with `prefix`. */
const named = (prefix: string): string[] => {
  try {
    return Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter(
      (name) => name?.startsWith(prefix) === true,
    ) as string[];
  } catch {
    return [];
  }
};

function parse<T>(shape: (value: unknown) => T | type.errors, raw: string | null): T | null {
  if (raw === null) return null;
  try {
    const value = shape(JSON.parse(raw));
    return value instanceof type.errors ? null : value;
  } catch {
    return null;
  }
}

/** Every entry of the person's, newest first. */
function entries(actorId: string) {
  const prefix = key(actorId, '');
  return named(prefix)
    .flatMap((name) => {
      const raw = read(name);
      const stored = parse(Stored, raw);
      return stored && raw !== null ? [{ id: name.slice(prefix.length), raw, stored }] : [];
    })
    .toSorted((a, b) => (b.stored.savedAt ?? '').localeCompare(a.stored.savedAt ?? ''));
}

const draftOf = ({ id, stored: { reopen: _reopen, ...rest } }: { id: string; stored: typeof Stored.infer }): Draft => ({ id, ...rest });
const sameWords = (a: DraftPost, b: DraftPost) =>
  a.community?.id === b.community?.id && a.title === b.title && a.url === b.url && a.body === b.body && a.nsfw === b.nsfw;

/** The person's drafts in this browser, newest first. */
export const listDrafts = (actorId: string): Draft[] => entries(actorId).map(draftOf);

/** Whether the draft is still what the form last saw: not deleted, nor changed by another tab. */
export const stillHeld = (actorId: string, held: Held): boolean => read(key(actorId, held.id)) === held.raw;

/** One draft, and the form's hold on it; null when it has gone. */
export function openDraft(actorId: string, id: string): { draft: Draft; held: Held } | null {
  const raw = read(key(actorId, id));
  const stored = parse(Stored, raw);
  return stored && raw !== null ? { draft: draftOf({ id, stored }), held: { id, raw } } : null;
}

/**
 * Keeps a post: over the draft it was opened from or last saved as (`over`), while that is still what the form left
 * there; else as a draft of its own, but never a second one of the same words. Null when the browser would not keep it.
 */
export function saveDraft(
  actorId: string,
  post: DraftPost,
  { over = null, reopen = false }: { over?: Held | null; reopen?: boolean } = {},
): Held | null {
  const kept = over && stillHeld(actorId, over) ? over : entries(actorId).find(({ stored }) => sameWords(stored, post));
  const id = kept?.id ?? crypto.randomUUID();
  const raw = JSON.stringify({ ...post, savedAt: new Date().toISOString(), ...(reopen && { reopen }) } satisfies typeof Stored.infer);
  return write(key(actorId, id), raw) ? { id, raw } : null;
}

export const deleteDraft = (actorId: string, id: string): void => remove(key(actorId, id));

/** Posted or discarded: the form's own draft goes, unless another tab has changed it since. */
export function forgetDraft(actorId: string, held: Held): void {
  if (stillHeld(actorId, held)) deleteDraft(actorId, held.id);
}

/** The draft Browse all communities left for the next Create post, once. */
export function takeReopened(actorId: string): { draft: Draft; held: Held } | null {
  const left = entries(actorId).find(({ stored }) => stored.reopen);
  if (!left) return null;
  const { reopen: _reopen, ...stored } = left.stored;
  const raw = JSON.stringify(stored);
  const written = write(key(actorId, left.id), raw);
  return { draft: draftOf(left), held: { id: left.id, raw: written ? raw : left.raw } };
}

const Old = type({ type: "'text' | 'link'", title: 'string', url: 'string', body: 'string', nsfw: 'boolean' });

/**
 * Takes over what the composer kept before drafts were a list: one draft for each community (its id in the key), one for
 * none and one carried by Browse. Each becomes an entry under a name of its own, so doing it twice, or in two tabs at
 * once, writes the same one; the old one goes only once that is written. `nameOf` names a community the page lists.
 * Drafts from before they were anyone's (no person in the key) are removed, as they were.
 */
export function takeOverOldDrafts(actorId: string, nameOf: (community: string) => string | null): void {
  for (const name of named(pageNames().unscopedDraft)) remove(name);
  for (const name of named(own(actorId))) {
    const slot = name.slice(own(actorId).length);
    if (slot.startsWith('draft-')) continue;
    const old = parse(Old, read(name));
    if (!old) continue;
    const { type: kind, url, ...words } = old;
    const entry: typeof Stored.infer = {
      ...words,
      // A text draft could hold an address typed before its type was changed.
      url: kind === 'link' || words.body === '' ? url : '',
      community: slot === 'none' || slot === 'carried' ? null : { id: slot, name: nameOf(slot) },
      savedAt: null,
      ...(slot === 'carried' && { reopen: true }),
    };
    if (write(key(actorId, `was-${slot}`), JSON.stringify(entry))) remove(name);
  }
}
