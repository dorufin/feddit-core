import type { JoinState } from '@feddit-core/ui/components/join-button';
import { useSyncExternalStore } from 'react';

// What the viewer did with a community's Join on this page, by community id: every row of that community, and its
// hover card, read it, so they all change together. A list keeps showing what the press did until the next load: an
// entry holds the server's standing it was pressed against (`from`), and a row whose newer data says something else
// (the next load) goes by that instead.

export type JoinPress = { from: 'none' | 'pending' | 'joined'; state: JoinState; busy: boolean };

const presses = new Map<string, JoinPress>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Records a press (or its answer) for `communityId`, keeping the standing the first press was made against. */
export function setJoinPress(communityId: string, change: Omit<JoinPress, 'from'> & { from?: JoinPress['from'] }) {
  const before = presses.get(communityId);
  presses.set(communityId, { ...change, from: before?.from ?? change.from ?? 'none' });
  for (const listener of listeners) listener();
}

/** The press on `communityId` this page made, if any. */
export const useJoinPress = (communityId: string) =>
  useSyncExternalStore(
    subscribe,
    () => presses.get(communityId),
    () => undefined,
  );
