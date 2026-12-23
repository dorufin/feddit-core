import { useCallback, useSyncExternalStore } from 'react';

// The comments a reader folded or opened during this visit, by comment id (Commons keeps folds for the
// visit, in the browser): a map in this module, so leaving for another page and coming Back finds them
// again, and a reload starts over. Only event handlers write it. The server's copy therefore stays empty,
// so no request sees another reader's folds, and a document's first render (and its hydration) never
// depends on it.

/**
 * The key of the comment a permalink page starts from, whose fold is that page's alone: it starts open there, however the
 * reader left it in the thread, and is forgotten with the page (`forgetFold`).
 */
export const pageFold = (id: string) => `page:${id}`;

const folds = new Map<string, boolean>();
const listeners = new Map<string, Set<() => void>>();

/** Records the reader's fold of comment `id` and re-renders the rows showing it. */
export function setFold(id: string, folded: boolean): void {
  folds.set(id, folded);
  for (const listener of listeners.get(id) ?? []) listener();
}

/** Drops a fold as the row it belongs to goes. */
export function forgetFold(id: string): void {
  folds.delete(id);
}

/**
 * The reader's own fold of comment `id` this visit, or undefined when they have not touched it. Only the rows
 * of that comment re-render when it changes.
 */
export function useFold(id: string): boolean | undefined {
  const subscribe = useCallback(
    (listener: () => void) => {
      const set = listeners.get(id) ?? new Set();
      set.add(listener);
      listeners.set(id, set);
      return () => {
        set.delete(listener);
        if (set.size === 0) listeners.delete(id);
      };
    },
    [id],
  );
  return useSyncExternalStore(
    subscribe,
    () => folds.get(id),
    () => undefined,
  );
}
