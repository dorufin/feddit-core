import { following, glide } from './core.ts';

/** What stands around `el` on the page, before and after it, but the docked reply. */
export const around = (el: HTMLElement): HTMLElement[] => {
  const main = el.closest('main');
  return [...following(el, main, '.pb-reply', true), ...following(el, main, '.pb-reply')];
};

/**
 * Runs `change`, which takes something out of the page or swaps it for something else, with `anchor` staying where it is seen:
 * `els` glide to where they belong instead, and `anchor` with them where the page is now too short for it to stay. `change`
 * must update the page before it returns (React's flushSync); `after` runs once `anchor` is back in its place and before
 * anything glides, so it can measure and scroll. Under reduced motion all of it is at once.
 */
export function giveWay(els: readonly HTMLElement[], anchor: HTMLElement, change: () => void, after?: () => void): void {
  const top = () => anchor.getBoundingClientRect().top;
  void glide(els, () => {
    const was = top();
    change();
    const moved = top() - was;
    if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: 'instant' });
    after?.();
  });
}
