import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { following, glide, play, settle, timing } from './core.ts';

// Things that arrive after the page has loaded (4B): a posted reply makes room and fades in, a feed's next
// batch fades in, a short status fades in and out. Only ever called for something the page added after load, never
// on a first render or hydration. Under reduced motion each is simply there, as before.

/** How long the one-time highlight behind an arrived reply takes to fade away. */
const WASH_MS = 1200;

const opacityOf = (el: Element) => {
  const value = Number(getComputedStyle(el).opacity);
  return Number.isFinite(value) ? value : 1;
};

export interface ArriveOptions {
  /** A highlight behind `el` (its `data-arrived` attribute's, drawn by the page's sheet) that fades away once. */
  wash?: boolean;
  /** What came with `el` and takes the room (by default `el`): a list drawn for its first item. */
  room?: HTMLElement;
  /** The element whose later siblings are the last to make room (by default the page's main). */
  within?: Element | null;
}

/**
 * `el` has just been drawn into the page: what lies below it glides down from where it was without it (one read
 * with it hidden, one with it shown), then `el` fades in and rises 4px.
 */
export function arrive(el: HTMLElement, { wash = false, room: taker = el, within }: ArriveOptions = {}): void {
  const room = timing('interaction', el);
  const reveal = timing('reveal', el);
  if (!room || !reveal) return;
  taker.hidden = true;
  void glide(following(taker, within === undefined ? taker.closest('main') : within), () => {
    taker.hidden = false;
  });
  // Once the room is made; until then the animation's first frame (fill both) holds it out of sight.
  const delay = room.spring.visualDuration;
  void play(
    el,
    { opacity: [0, 1], transform: ['translateY(4px)', 'translateY(0px)'] },
    { ...reveal.spring, delay, opacity: { ...reveal.tween, delay } },
    reveal.settle + delay * 1000,
  );
  if (!wash) return;
  el.setAttribute('data-arrived', '');
  const done = () => el.removeAttribute('data-arrived');
  try {
    el.animate({ opacity: [1, 0] }, { pseudoElement: '::after', duration: WASH_MS, delay: delay * 1000, easing: 'ease-in' }).finished.then(
      done,
      done,
    );
  } catch {
    done();
  }
}

/** `els` have just replaced a loading placeholder of their shape: they fade in together, opacity only. */
export function fadeIn(els: readonly HTMLElement[]): void {
  const reveal = els[0] ? timing('reveal', els[0]) : null;
  if (!reveal) return;
  for (const el of els) void play(el, { opacity: [0, 1] }, reveal.tween, reveal.settle);
}

/**
 * A short status that fades in when it appears and out when it is cleared. Returns what to show, which holds the
 * last value while it fades out, and the ref for the element that fades (the live region itself will do: the text
 * goes in when it did before, and a cleared one stays faded until the next). A value the page starts with shows at
 * once; under reduced motion every change is instant.
 */
export function useFadeOut<T>(value: T): [shown: T, ref: RefObject<HTMLElement | null>] {
  const ref = useRef<HTMLElement>(null);
  const [previous, setPrevious] = useState(value);
  const [held, setHeld] = useState<{ value: T } | null>(null);
  // Cleared: hold the last value for its fade (React redraws at once, before anything is committed).
  if (value !== previous) {
    setPrevious(value);
    setHeld(!value && previous ? { value: previous } : null);
  }
  const shown = !value && held ? held.value : value;
  const shownBefore = useRef(shown);
  const fading = useRef(false);

  useLayoutEffect(() => {
    const el = ref.current;
    const appeared = Boolean(shown) && !shownBefore.current;
    shownBefore.current = shown;
    if (!el) return;
    if (!value && held) {
      const fade = timing('dismiss', el);
      if (!fade) return void setHeld(null);
      let live = true;
      fading.current = true;
      void play(el, { opacity: [opacityOf(el), 0] }, fade.tween, fade.settle, true).then(() => live && setHeld(null));
      return () => {
        live = false;
      };
    }
    if (!value || !(appeared || fading.current)) return;
    // Appeared, or back before its fade out ended: in from where it is.
    fading.current = false;
    const reveal = timing('reveal', el);
    if (reveal) void play(el, { opacity: [appeared ? 0 : opacityOf(el), 1] }, reveal.tween, reveal.settle);
    else settle(el);
  }, [value, held, shown]);

  return [shown, ref];
}
