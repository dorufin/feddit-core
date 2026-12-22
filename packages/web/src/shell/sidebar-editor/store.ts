import type { SidebarLayout } from '@feddit-core/schema/sidebar';
import { useCallback, useSyncExternalStore } from 'react';
import { changeCount } from './draft.ts';

// The sidebar editor's one draft, kept outside any page so every place that edits the sidebar (the settings page now,
// the sidebar's own Edit sidebar later) shares it while the tab is open: leaving the page keeps it, a reload drops it.
// It belongs to the saved layout it started from; once another is saved (here or by another admin) it is dropped.

type Draft = { base: string; layout: SidebarLayout };
let current: Draft | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const set = (next: Draft | null) => {
  current = next;
  for (const listener of listeners) listener();
};

/**
 * The draft for `saved` (the merged layout as stored): `layout` is the draft, or `saved` while there is none;
 * `change` applies one edit to it, `discard` drops it, and `changes` counts what it changes (draft.ts changeCount).
 */
export function useSidebarDraft(saved: SidebarLayout) {
  const base = JSON.stringify(saved);
  // The server's page and hydration draw the saved layout; a draft from earlier in this tab shows just after.
  const draft = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  const layout = draft?.base === base ? draft.layout : saved;
  const change = useCallback(
    (edit: (layout: SidebarLayout) => SidebarLayout) => {
      const from = current?.base === base ? current.layout : (JSON.parse(base) as SidebarLayout);
      set({ base, layout: edit(from) });
    },
    [base],
  );
  const discard = useCallback(() => set(null), []);
  return { layout, change, discard, changes: changeCount(saved, layout) };
}
