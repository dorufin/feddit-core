import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { following, glide, play, settle, timing } from './core.ts';

// Things that leave a list (2A): the row fades out, then it is taken out and what follows glides up into
// its place. The page still decides what leaves: `remove` takes the row out of its own state, so the data alone
// says what is listed, and the row is gone whether or not the motion ran.

export interface LeaveOptions {
  /** Runs right after the row is taken out, when focus was in it: the page moves focus where it should go. */
  refocus?: () => void;
  /** The element whose later siblings are the last to glide (by default the page's main). */
  within?: Element | null;
  /** Elements that stay where they are, docked to the viewport, with the parts of the page that hold them. */
  still?: string;
}

/** Fades `row` out (Mux's dismiss) and holds it so, for it to be taken out. */
export async function fadeOut(row: HTMLElement): Promise<void> {
  const fade = timing('dismiss', row);
  if (!fade || !row.isConnected) return;
  const from = Number(getComputedStyle(row).opacity);
  await play(row, { opacity: [Number.isFinite(from) ? from : 1, 0] }, fade.tween, fade.settle, true);
}

/**
 * Fades `row` out (Mux's dismiss), then runs `remove`, which must take the row out of the DOM before it returns
 * (React's flushSync, as useGone's `hide` does), and glides what follows into the gap. Under reduced motion `remove`
 * runs at once. A row the page keeps after `remove` shows again. Resolves once everything is at rest.
 */
export async function leave(row: HTMLElement, remove: () => void, { refocus, within, still }: LeaveOptions = {}): Promise<void> {
  await fadeOut(row);
  const held = row.contains(document.activeElement);
  const moved = glide(row.isConnected ? following(row, within === undefined ? row.closest('main') : within, still) : [], remove);
  if (row.isConnected) settle(row);
  if (held) refocus?.();
  await moved;
}

const none: ReadonlySet<never> = new Set();

/**
 * The ids a list has taken out ahead of its data (leave's `remove`): `gone` holds them until the data the list is
 * drawn from changes, when that data says again what is listed. `hide` adds one and draws the list at once.
 */
export function useGone<Id>(data: unknown): { gone: ReadonlySet<Id>; hide: (id: Id) => void } {
  const [state, setState] = useState<{ data: unknown; ids: ReadonlySet<Id> }>(() => ({ data, ids: none }));
  const latest = useRef(data);
  useLayoutEffect(() => {
    latest.current = data;
  });
  const hide = useCallback(
    (id: Id) =>
      flushSync(() => setState((now) => ({ data: latest.current, ids: new Set(now.data === latest.current ? now.ids : none).add(id) }))),
    [],
  );
  return { gone: state.data === data ? state.ids : none, hide };
}
