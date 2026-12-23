import type { MouseEvent, PointerEvent } from 'react';
import { rowPress } from './row-press.ts';

// A finger's tap on a comment's own space, at phone width, folds or opens it as its fold button does. The browser decides
// what a tap is (its click: no scroll, pinch or long press ends in one); this decides whose it was and what it was on.
// WebKit calls the click after a finger's tap a mouse's, so the finger is noted as it lands.

/** The stylesheets' phone (comment-thread.css). */
const phone = '(max-width: 859.98px)';
/** Longer from landing to click than this is a hold. */
const TAP_MS = 700;
/** The second tap of a double tap comes within this. */
const DOUBLE_MS = 400;
/** What has a use of its own for a tap, beside rowPress's controls: it opens, scrolls or is there to be selected. */
const ownUse = '.spoiler, details, pre, table, .pb-comment__link';

export const fingerOnPhone = (pointerType: string | undefined) => pointerType === 'touch' && window.matchMedia(phone).matches;

/** A screen reader's press, which has no size (Android's have, but come as a mouse's; a finger there may have none). */
const unsized = ({ width, height }: PointerEvent) => width === 0 && height === 0 && !/android/i.test(navigator.userAgent);

/** The comment row `target` is the own space of: in its author line, text or actions, not among its replies. */
function rowOf(target: EventTarget): Element | null {
  const part = (target as Element).closest('.pb-comment__head, .pb-comment__main, .pb-comment__kids');
  return part && !part.matches('.pb-comment__kids') ? part.parentElement : null;
}

/** One thread's taps: the handlers for its box, and `folds`, where each comment's row keeps what a tap on it does. */
export function createCommentTaps() {
  const folds = new WeakMap<Element, () => void>();
  let press: { row: Element; at: number; writing: HTMLElement | null } | null = null;
  let foldedAt = -Infinity;
  return {
    folds,
    onPointerDown(event: PointerEvent) {
      press = null;
      const row = rowOf(event.target);
      if (!row || !event.isPrimary || !fingerOnPhone(event.pointerType) || unsized(event)) return;
      // Neither the tap that lets a selection go, nor the second of a double tap, whose first folded: under it the
      // comment would open again, or the one that took its place fold.
      if (window.getSelection()?.isCollapsed === false || event.timeStamp - foldedAt < DOUBLE_MS) return;
      const focused = document.activeElement;
      const writing = focused instanceof HTMLElement && focused.matches('input, textarea, [contenteditable]') ? focused : null;
      press = { row, at: event.timeStamp, writing };
    },
    onClick(event: MouseEvent<HTMLElement>) {
      const from = press;
      press = null;
      // A script's or a screen reader's click has no detail.
      if (!from || event.detail === 0 || event.timeStamp - from.at > TAP_MS) return;
      const target = event.target as Element;
      if (rowOf(target) !== from.row || target.closest(ownUse) || !rowPress(event)) return;
      // While something is being written the tap only puts the keyboard away, also where the browser leaves the focus.
      if (from.writing) return from.writing.blur();
      // An open editor would go with the fold, and its draft from view.
      if (from.row.querySelector('.pb-comment__editor')) return;
      foldedAt = event.timeStamp;
      folds.get(from.row)?.();
    },
  };
}

export type CommentTaps = ReturnType<typeof createCommentTaps>;
