import { animate, releaseElement, type AnimationOptions } from 'motion';

// What every motion helper shares: when to move at all, Mux's timings, one animation at a time per element, and
// the glide of what follows a change (FLIP). Reduced motion is checked here, always: Mux keeps some roles' timings
// under reduced motion and skips its own moves in script, so its tokens are no gate. Each helper's instant path
// runs its change in the same task, as the page did before it moved; so do browsers (and jsdom) without
// element.animate(). Nothing here touches the DOM at module load or while React renders.

/** Mux's motion roles these helpers use: the glide (interaction), things that come (reveal) and go (dismiss). */
export type MotionRole = 'interaction' | 'reveal' | 'dismiss';

export interface Timing {
  /** For Motion: the role's spring, Mux's perceived duration and bounce. */
  spring: { type: 'spring'; visualDuration: number; bounce: number };
  /** For Motion: the role's settle duration on Mux's curve, as Mux's own exits run. */
  tween: { duration: number; ease: (progress: number) => number };
  /** The role's settle time in ms: how long either takes to come to rest. */
  settle: number;
}

/**
 * Motion is reduced for `el`: the system setting, or Mux's `data-muxui-motion="reduced"` on it or an ancestor.
 * Also true where the browser cannot animate.
 */
export function reducedMotion(el: Element): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function' || typeof el.animate !== 'function') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches || el.closest("[data-muxui-motion='reduced']") !== null;
}

const ms = (value: string) => {
  const match = /^(\d*\.?\d+)(ms|s)$/.exec(value.trim());
  return match ? Number(match[1]) * (match[2] === 's' ? 1000 : 1) : Number.NaN;
};

/** Mux's `linear(…)` curve as a function, evenly spaced points only (which is what Mux compiles). */
function curve(value: string): ((progress: number) => number) | null {
  const match = /^linear\(([^)]+)\)$/.exec(value.trim());
  const points = match?.[1]?.split(',').map(Number) ?? [];
  if (points.length < 2 || !points.every(Number.isFinite)) return null;
  const last = points.length - 1;
  return (progress) => {
    const at = Math.min(last, Math.max(0, progress * last));
    const index = Math.floor(at);
    const from = points[index] ?? 1;
    return index === last ? from : from + ((points[index + 1] ?? 1) - from) * (at - index);
  };
}

const easeOut = (progress: number) => 1 - (1 - progress) ** 2;

/**
 * A Mux role's timing, read from its tokens on the root (`--muxui-semantic-motion-<role>-transition-*`), or null when
 * `el` should not move: reduced motion, or a role Mux has set to nothing.
 */
export function timing(role: MotionRole, el: Element): Timing | null {
  if (reducedMotion(el)) return null;
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => style.getPropertyValue(`--muxui-semantic-motion-${role}-transition-${name}`);
  const visual = ms(token('spring-visual-duration'));
  const settle = ms(token('duration'));
  if (!(visual > 0) || !(settle > 0)) return null;
  const bounce = Number(token('spring-bounce').trim() || 0);
  return {
    spring: { type: 'spring', visualDuration: visual / 1000, bounce: bounce >= 0 && bounce <= 1 ? bounce : 0 },
    tween: { duration: settle / 1000, ease: curve(token('easing')) ?? easeOut },
    settle,
  };
}

type Frames = { opacity?: [number, number]; transform?: [string, string] };

// Each element's running animation, by the function that ends it, so a newer one (or a page taking over) stops it.
const running = new WeakMap<Element, () => void>();

/** Drops what Motion leaves inline on `el` once its animation is over. */
function clear(el: HTMLElement) {
  releaseElement(el);
  el.style.removeProperty('opacity');
  el.style.removeProperty('transform');
  if (el.style.length === 0) el.removeAttribute('style');
}

/** Ends `el`'s animation where it is going (no end value is kept) and clears what it left inline. */
export function settle(el: HTMLElement): void {
  running.get(el)?.();
  clear(el);
}

/**
 * Runs one animation on `el`, ending any it was running. It always ends: finished, taken over, or at the latest a
 * little after `settle` ms, so nothing waits on it for ever. At the end its inline values go, unless `hold`, which
 * keeps the end values Motion writes (a faded row that is about to be taken out). Resolves once it has ended.
 */
export function play(el: HTMLElement, frames: Frames, options: AnimationOptions, settleMs: number, hold = false): Promise<void> {
  running.get(el)?.();
  return new Promise((done) => {
    let controls: ReturnType<typeof animate>;
    try {
      controls = animate(el, frames, options);
    } catch {
      // A browser that refuses it: the change goes ahead as if instant.
      clear(el);
      return done();
    }
    const end = (finished: boolean) => {
      if (running.get(el) !== stop) return;
      running.delete(el);
      clearTimeout(limit);
      if (!finished) controls.cancel();
      if (finished && hold) releaseElement(el);
      else clear(el);
      done();
    };
    const stop = () => end(false);
    running.set(el, stop);
    const limit = setTimeout(stop, settleMs + 500);
    controls.then(
      () => end(true),
      () => end(false),
    );
  });
}

/**
 * What lies after `el` on the page: its later siblings and those of each ancestor, up to (not including) `within`'s.
 * The elements a change to `el`'s size moves. Elements matching `still` (a bar docked to the viewport) are left
 * out, and so is any element holding one, whose other children are taken instead: a transform on it would carry
 * the docked bar along. `before` takes what lies before `el` instead.
 */
export function following(el: Element, within: Element | null = el.closest('main'), still?: string, before = false): HTMLElement[] {
  const out: HTMLElement[] = [];
  const side = before ? 'previousElementSibling' : 'nextElementSibling';
  const take = (next: Element) => {
    if (!(next instanceof HTMLElement) || (still && next.matches(still))) return;
    if (still && next.querySelector(still)) [...next.children].forEach(take);
    else out.push(next);
  };
  for (let node: Element | null = el; node && node !== within; node = node.parentElement)
    for (let next = node[side]; next; next = next[side]) take(next);
  return out;
}

const top = (el: Element) => el.getBoundingClientRect().top;

/**
 * FLIP: reads where `els` are (a glide in flight included), runs `change`, which must update the DOM before it
 * returns (React's flushSync), reads again, and glides each element that moved from where it was seen to its new
 * place, with transform alone, on Mux's interaction spring. One batch of reads before the change and one after.
 * Resolves once every glide has ended.
 */
export function glide(els: readonly HTMLElement[], change: () => void): Promise<void> {
  const spring = els[0] ? timing('interaction', els[0]) : null;
  if (!spring) {
    change();
    return Promise.resolve();
  }
  const before = els.map(top);
  els.forEach(settle);
  change();
  const after = els.map(top);
  return Promise.all(
    els.map((el, index) => {
      const from = (before[index] ?? 0) - (after[index] ?? 0);
      if (!el.isConnected || Math.abs(from) < 0.5) return null;
      return play(el, { transform: [`translateY(${from}px)`, 'translateY(0px)'] }, spring.spring, spring.settle);
    }),
  ).then(() => undefined);
}
