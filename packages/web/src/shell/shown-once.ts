import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';

const root = getRouteApi('__root__');

/**
 * What a page's loader hands out a single time (recovery codes, a new API token, an invite's code: kept-pages.ts
 * takesOnce), held in the page's state: `value` is null the next time the page's data loads, which a star in the sidebar
 * is enough for, and what was shown stays until the person leaves the page, or `forget` (its Done). Held for the person it
 * was shown to only: the data also loads again when another tab has signed in as someone else (viewer-sync.ts).
 */
export function useShownOnce<Value>(value: Value | null): [shown: Value | null, forget: () => void] {
  const viewer = root.useLoaderData({ select: ({ session }) => session?.actorId });
  const [held, setHeld] = useState({ viewer, value, shown: value });
  let { shown } = held;
  if (viewer !== held.viewer || value !== held.value) {
    shown = value ?? (viewer === held.viewer ? held.shown : null);
    setHeld({ viewer, value, shown });
  }
  return [shown, () => setHeld((now) => ({ ...now, shown: null }))];
}
