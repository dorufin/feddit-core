import { useSyncExternalStore } from 'react';

// Whether the sidebar shows its editor in its own place (round B, "Edit sidebar" at its foot), kept outside the shell
// so the button, the editor and the shell agree. Off in the server's page and until a press turns it on.

let editing = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function setSidebarEditing(on: boolean): void {
  editing = on;
  for (const listener of listeners) listener();
}

export const useSidebarEditing = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => editing,
    () => false,
  );

/** The id of the sidebar's Edit sidebar button, where focus goes back when the editor closes. */
export const editSidebarId = 'pb-side-edit';
