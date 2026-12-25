import { bringIntoSight, dropKeyboardRoom } from '@feddit-core/ui/components/comment-box';
import { arrive, fadeIn } from '@feddit-core/ui/motion/arrive.ts';
import { following, settle as stopMotion } from '@feddit-core/ui/motion/core.ts';
import { around, giveWay } from '@feddit-core/ui/motion/give-way.ts';
import { fadeOut } from '@feddit-core/ui/motion/leave.ts';
import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/** The text being written in the thread: an edit of the viewer's own comment `id`, or a reply to it. */
export interface Writing {
  kind: 'edit' | 'reply';
  id: string;
}

const boxNow = () => document.querySelector<HTMLElement>('.th-thread .pb-comment-box');
export const rowOf = (id: string) => document.getElementById(`comment-${id}`);
const headOf = (id: string) => rowOf(id)?.querySelector<HTMLElement>(':scope > .pb-comment__head');
/** A reply's box in its place under the comment, which is what comes and goes; an edit's stands for the text. */
const placeOf = (box: HTMLElement) => box.closest<HTMLElement>('.pb-comment__answer') ?? box;

/**
 * One text at a time is written in the thread, an edit (own.tsx) or a reply (replies.tsx): opening one closes the other, and
 * each keeps its own words. The comment it is opened on stays where it is seen while what stands around the boxes glides.
 */
export function useWriting(initial: Writing | null) {
  const router = useRouter();
  const [now, setNow] = useState(initial);
  // Read by handlers that rows keep from an earlier render.
  const latest = useRef(now);
  useLayoutEffect(() => {
    latest.current = now;
  });
  const sending = useRef(false);

  /** Drops what opened a box or a question from the address (?edit=, ?reply=, ?delete=) once it is closed, so a reload does not open it again. */
  function settle() {
    const url = new URL(window.location.href);
    const opened = ['edit', 'reply', 'delete'].filter((name) => url.searchParams.has(name));
    if (opened.length === 0) return;
    for (const name of opened) url.searchParams.delete(name);
    void router.navigate({ href: `${url.pathname}${url.search}${url.hash}`, replace: true, resetScroll: false });
  }

  function end(box: HTMLElement | null, after?: () => void) {
    const head = latest.current && headOf(latest.current.id);
    const remove = () => {
      dropKeyboardRoom();
      flushSync(() => setNow(null));
    };
    if (box && head) return giveWay(around(placeOf(box)), head, remove, after);
    remove();
    after?.();
  }

  return {
    now,
    /** Whether the open text's box is on the page: a fold or another sort may have taken it away. */
    drawn: () => boxNow() !== null,
    /** Marks that the open text is on its way: until it is answered no other opens. */
    hold(on: boolean) {
      sending.current = on;
    },
    /** Opens the box, brings it into view and puts the caret in it. */
    open(next: Writing) {
      const was = latest.current;
      const old = boxNow();
      const head = headOf(next.id);
      const show = () => flushSync(() => setNow(next));
      if (sending.current || (old && was?.kind === next.kind && was.id === next.id)) {
        // Open already, or on its way closed, which this calls off.
        if (!sending.current) show();
      } else {
        const actions = head?.parentElement?.querySelector(':scope > .pb-comment__main > .pb-comment__actions');
        // What follows the old box and what follows the new one, once each.
        if (old && head) giveWay([...new Set([...around(placeOf(old)), ...(actions ? following(actions) : [])])], head, show);
        else show();
        const box = boxNow();
        if (box && next.kind === 'reply') {
          if (old) fadeIn([placeOf(box)]);
          else arrive(placeOf(box));
        }
        if (box) bringIntoSight(box);
      }
      const text = boxNow()?.querySelector('textarea');
      text?.focus({ preventScroll: true });
      text?.setSelectionRange(text.value.length, text.value.length);
    },
    /** Closes the box on the reader's word; what it held is kept by whoever opened it. `back` puts focus where it came from. */
    async close(back: () => void) {
      const closing = latest.current;
      const box = boxNow();
      settle();
      if (box && closing?.kind === 'reply') await fadeOut(placeOf(box));
      // Opened again, another in its place, or sent after all while it faded.
      if (latest.current !== closing || sending.current) return box?.isConnected ? stopMotion(placeOf(box)) : undefined;
      const focused = !box || box.contains(document.activeElement);
      end(box);
      if (focused) back();
    },
    /** Closes the box because its text has been sent; `after` runs with the page as it then is, before anything moves. */
    done(after?: () => void) {
      settle();
      end(boxNow(), after);
    },
  };
}
