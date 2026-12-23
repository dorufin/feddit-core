import { animate, motionValue, type MotionValue } from 'motion';
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { timing } from './core.ts';

// A box that opens in place, and closes again: its field glides from one line to its text's height while what comes
// with the field makes its room and fades in. One number carries it all, from 0 (closed) to 1 (open), on Mux's reveal
// spring there and its dismiss spring back, so the parts cannot drift apart and turning back half way goes on from
// what is on screen, at the speed it had. Under reduced motion both ends are drawn at once.

/** The height a closed field has in its own sheet: one line. */
const LINE = 'var(--muxui-semantic-control-size-md)';

type Styles = Record<string, string>;

const heightOf = (el: HTMLElement) => el.getBoundingClientRect().height;
const px = (value: number) => `${value}px`;

/** Inline styles that go together at the end, and step aside while the page is measured without them. */
function inlineStyles() {
  const written = new Map<HTMLElement, Styles>();
  const strip = () => {
    for (const [el, styles] of written) for (const name in styles) el.style.removeProperty(name);
  };
  const write = (el: HTMLElement, styles: Styles) => {
    written.set(el, Object.assign(written.get(el) ?? {}, styles));
    for (const name in styles) el.style.setProperty(name, styles[name]!);
  };
  return {
    write,
    without<T>(read: () => T): T {
      strip();
      const found = read();
      for (const [el, styles] of written) write(el, styles);
      return found;
    },
    clear() {
      strip();
      for (const el of written.keys()) if (el.getAttribute('style') === '') el.removeAttribute('style');
      written.clear();
    },
  };
}

/**
 * Draws `box` part way, on every change of `at`, from sizes read once as it sets out (and again as the field is typed
 * in). `seen` is the field's height as last drawn, where a box turned back sets out from. Returns what ends it.
 */
function drawing(
  box: HTMLElement,
  open: boolean,
  folds: string,
  field: string | undefined,
  at: MotionValue<number>,
  seen: { height: number },
) {
  const inline = inlineStyles();
  const text = field ? box.querySelector<HTMLElement>(field) : null;
  // Each fold takes its parent's row gap with it.
  const rows = [...box.querySelectorAll<HTMLElement>(folds)].map((el) => {
    const parent = el.parentElement!;
    return { el, parent, height: heightOf(el), gap: Number.parseFloat(getComputedStyle(parent).rowGap) || 0 };
  });
  const start = at.get();
  const end = open ? 1 : 0;
  const leg = { at: start, from: 0, to: 0 };
  if (text) {
    const natural = heightOf(text);
    inline.write(text, { 'min-block-size': '0px', overflow: 'hidden', 'block-size': LINE });
    const line = heightOf(text);
    leg.from = start === 0 ? line : start === 1 ? natural : seen.height;
    leg.to = open ? natural : line;
  }
  for (const { el } of rows) {
    // As far as the box's own edge, so the buttons and their focus rings are not cut short of it.
    inline.write(el, { overflow: 'clip', 'overflow-clip-margin': 'var(--muxui-semantic-layout-inset-small)' });
    // On its way out it takes no press and no focus.
    el.inert = !open;
  }

  const draw = (value: number) => {
    // A spring turned back at speed can pass its end by a hair.
    const progress = Math.min(1, Math.max(0, value));
    if (text) {
      seen.height = leg.at === end ? leg.to : leg.from + ((leg.to - leg.from) * (progress - leg.at)) / (end - leg.at);
      inline.write(text, { 'block-size': px(seen.height) });
    }
    for (const { el, parent, height, gap } of rows) {
      inline.write(el, { 'block-size': px(height * progress), opacity: String(progress) });
      inline.write(parent, { 'row-gap': px(gap * progress) });
    }
  };
  // Typed in as it opens: from here it is on its way to its new height.
  const typed = () => {
    if (!text || !open) return;
    leg.to = inline.without(() => heightOf(text));
    leg.at = Math.min(1, Math.max(0, at.get()));
    leg.from = seen.height;
    draw(at.get());
  };
  text?.addEventListener('input', typed);
  const stop = at.on('change', draw);
  draw(start);
  return () => {
    stop();
    text?.removeEventListener('input', typed);
    for (const { el } of rows) el.inert = false;
    inline.clear();
  };
}

export interface Opening {
  /** Open, or still on its way closed: what opens with the box is drawn until this is false. */
  there: boolean;
  /** Ends a motion where it is going. */
  finish: () => void;
  /** The next opening is at once: the page showed the box open already (it was typed in before hydration). */
  skip: () => void;
}

/**
 * Opens and closes the box in `root` as `open` changes; what it starts as does not move. `folds` selects what comes
 * with the box and goes with it, drawn whenever `there` is true, and `field` the text that is one line while it is
 * closed, which has focus and takes typing throughout. At rest no inline style is left, so the field grows with its
 * text again.
 */
export function useOpening(root: RefObject<HTMLElement | null>, open: boolean, folds: string, field?: string): Opening {
  const [there, setThere] = useState(open);
  if (open && !there) setThere(true);
  const [at] = useState(() => motionValue(open ? 1 : 0));
  const was = useRef(open);
  const seen = useRef({ height: 0 });
  const skipped = useRef(false);
  const ending = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    const box = root.current;
    if (!box || was.current === open) return;
    was.current = open;
    const end = open ? 1 : 0;
    const role = skipped.current ? null : timing(open ? 'reveal' : 'dismiss', box);
    skipped.current = false;
    if (!role) {
      at.jump(end);
      // Drawn again before anything is painted.
      // oxlint-disable-next-line react/set-state-in-effect
      return setThere(open);
    }
    const clear = drawing(box, open, folds, field, at, seen.current);
    const stop = () => {
      if (ending.current !== finish) return false;
      ending.current = null;
      at.stop();
      return true;
    };
    const finish = () => {
      if (!stop()) return;
      at.jump(end);
      // Taken out before the styles go, so the last frame and the page at rest are the same.
      if (!open) flushSync(() => setThere(false));
      clear();
    };
    ending.current = finish;
    void animate(at, end, role.spring).then(finish);
    return () => {
      if (stop()) clear();
    };
  }, [root, open, folds, field, at]);

  return {
    there,
    finish: useCallback(() => ending.current?.(), []),
    skip: useCallback(() => {
      skipped.current = true;
    }, []),
  };
}
