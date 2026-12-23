import { reducedMotion } from './core.ts';

// Brings the reader to a comment and marks it for a moment, so the eye finds it.

/** The mark stands while the page travels to it, then fades away once. */
const HOLD_MS = 600;
const FADE_MS = 1500;

let unmark = () => {};

/** Scrolls comment row `row` to the top of the page, clear of the sticky bars (the root's scroll padding). */
const toTop = (row: HTMLElement, behavior: ScrollBehavior) => row.scrollIntoView({ block: 'start', behavior });

/** Brings `row` to the top of the page, at once and unmarked, if its author line is above it or under the bars. */
export function keepInView(row: HTMLElement): void {
  const bars = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBlockStart) || 0;
  const line = row.querySelector('.pb-comment__head') ?? row;
  if (line.getBoundingClientRect().top < bars) toTop(row, 'instant');
}

/**
 * Scrolls comment row `row` to the top of the page (`toTop`) and marks it with the linked comment's band (its
 * `data-marked` attribute's, drawn by comment-thread.css). Under reduced motion the page goes there at once, and the mark
 * goes without a fade. A linked comment has its band already.
 */
export function bringTo(row: HTMLElement): void {
  unmark();
  const still = reducedMotion(row);
  toTop(row, still ? 'instant' : 'smooth');
  if (row.hasAttribute('data-focus')) return;
  row.setAttribute('data-marked', '');
  // The band is two that meet: behind the author line, and behind the text and actions.
  const fade = (part: string, pseudoElement?: string) =>
    row
      .querySelector(`:scope > ${part}`)
      ?.animate(
        { backgroundColor: 'transparent' },
        { duration: FADE_MS, delay: HOLD_MS, easing: 'ease-in', fill: 'forwards', ...(pseudoElement && { pseudoElement }) },
      );
  const fades = still ? [] : [fade('.pb-comment__head'), fade('.pb-comment__main', '::before')];
  const timer = setTimeout(() => unmark(), HOLD_MS + FADE_MS);
  unmark = () => {
    unmark = () => {};
    clearTimeout(timer);
    row.removeAttribute('data-marked');
    for (const one of fades) one?.cancel();
  };
}
