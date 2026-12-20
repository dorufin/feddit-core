import { useEffect, useRef, useState } from 'react';
import { CONFIRM_MS } from './confirm-motion.ts';

/** How long a More menu's trigger shows the bookmark after a save or an unsave: the confirm motion, then a moment more. */
export const SAVE_MARK_MS = CONFIRM_MS + 600;

/** What a save just did, while its trigger shows it: whether the post is now saved. */
export type SaveMark = { saved: boolean } | null;

/**
 * A More menu's answer to Save (the post page's and a feed row's ⋯): once the trigger's spinner is over, `play`
 * marks the trigger with the bookmark for SAVE_MARK_MS, filled once saved, which confirm-motion.css drops in (or
 * settles, for an unsave), and the byline's Saved marker with it; `said` is the polite status for screen readers,
 * as the follow bell's. `clear` forgets both as the next press starts. A refusal plays nothing.
 */
export function useSaveConfirm() {
  const [mark, setMark] = useState<SaveMark>(null);
  const [said, setSaid] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const clear = () => {
    clearTimeout(timer.current);
    setMark(null);
    setSaid('');
  };
  const play = (saved: boolean, text: string) => {
    clearTimeout(timer.current);
    setMark({ saved });
    setSaid(text);
    timer.current = setTimeout(() => setMark(null), SAVE_MARK_MS);
  };
  return { mark, said, play, clear };
}

/** The trigger's data-confirm while it shows a mark: on for a save, off for an unsave. */
export const markConfirm = (mark: SaveMark) => (mark ? (mark.saved ? 'on' : 'off') : undefined);
