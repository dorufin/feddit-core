import type { Flight, Point } from './flight.ts';

// What a mouse, fingers, a trackpad and the keyboard do to an open picture.

/** A press that moves this far is a drag. */
const MOVED = 8;
/** Two presses within this many ms are one double press. */
const DOUBLE = 300;
/** A wheel at rest for this many ms has stopped. */
const STILL = 140;

/** Listens on `root` until `signal`; `close` is called for a press beside the picture, a swipe down and Escape. */
export function listen(root: HTMLElement, picture: HTMLElement, flight: Flight, close: () => void, signal: AbortSignal): void {
  const fingers = new Map<number, Point>();
  let mode: 'press' | 'swipe' | 'drag' | 'pinch' = 'press';
  let start = { at: { x: 0, y: 0 }, pan: { x: 0, y: 0 }, zoom: 1, middle: { x: 0, y: 0 }, apart: 1 };
  // The second press of a double press on the page's picture is not one on the open picture.
  let pressed = { time: performance.now(), x: 0, y: 0 };

  const between = () => {
    const [a, b] = [...fingers.values()] as [Point, Point];
    return { apart: Math.hypot(a.x - b.x, a.y - b.y) || 1, middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };
  const begin = (at: Point) => {
    for (const value of [flight.zoom, flight.pan.x, flight.pan.y]) value.stop();
    start = { ...start, at, pan: { x: flight.pan.x.get(), y: flight.pan.y.get() }, zoom: flight.zoom.get() };
  };

  root.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || flight.closing || (event.target as Element).closest('.pb-viewer__controls')) return;
      const at = { x: event.clientX, y: event.clientY };
      root.setPointerCapture(event.pointerId);
      fingers.set(event.pointerId, at);
      if (fingers.size === 1) {
        mode = 'press';
        begin(at);
      } else if (fingers.size === 2) {
        // A swipe that gains a finger goes on as a pinch from where it is.
        for (const axis of ['x', 'y'] as const) {
          flight.pan[axis].jump(flight.pan[axis].get() + flight.swipe[axis].get());
          flight.swipe[axis].jump(0);
        }
        mode = 'pinch';
        begin(at);
        Object.assign(start, between());
      }
    },
    { signal },
  );

  root.addEventListener(
    'pointermove',
    (event) => {
      if (!fingers.has(event.pointerId) || flight.closing) return;
      const at = { x: event.clientX, y: event.clientY };
      fingers.set(event.pointerId, at);
      if (mode === 'pinch') {
        if (fingers.size < 2) return;
        const { apart, middle } = between();
        flight.pinch(start, middle, apart / start.apart);
        return;
      }
      const x = at.x - start.at.x;
      const y = at.y - start.at.y;
      if (mode === 'swipe') flight.swipeTo(x, y);
      else if (mode === 'drag') flight.drag(start.pan.x + x, start.pan.y + y);
      else if (Math.hypot(x, y) > MOVED) {
        mode = flight.zoom.get() > 1.01 ? 'drag' : 'swipe';
        // Counted from here, so the picture does not leap the distance that told a drag from a press.
        start.at = at;
        root.toggleAttribute('data-held', true);
      }
    },
    { signal },
  );

  const up = (event: PointerEvent) => {
    const at = fingers.get(event.pointerId);
    if (!at || !fingers.delete(event.pointerId) || flight.closing) return;
    if (fingers.size > 0) {
      // Of two fingers one is left, which goes on as a drag.
      if (mode === 'pinch') begin([...fingers.values()][0]!);
      mode = 'drag';
      return;
    }
    root.toggleAttribute('data-held', false);
    if (mode === 'swipe') {
      if (flight.releaseSwipe()) close();
    } else if (mode !== 'press') flight.release(at);
    else if (event.type === 'pointerup') press(at, event.pointerType === 'mouse');
  };
  root.addEventListener('pointerup', up, { signal });
  root.addEventListener('pointercancel', up, { signal });

  /** A click zooms in at its point and out again, a double click once; a finger needs two taps, as one is often a slip. */
  const press = (at: Point, mouse: boolean) => {
    const box = picture.getBoundingClientRect();
    if (at.x < box.left || at.x > box.right || at.y < box.top || at.y > box.bottom) return close();
    const time = performance.now();
    const double = time - pressed.time < DOUBLE && (mouse || Math.hypot(at.x - pressed.x, at.y - pressed.y) < 40);
    pressed = { time: double && !mouse ? 0 : time, ...at };
    if (double !== mouse) flight.zoomTo(flight.zoom.get() > 1.01 ? 1 : flight.step, at);
  };

  // A scroll still running on when the picture was pressed is not a zoom: the wheel counts once it has rested.
  let wheeled = performance.now();
  let rested = false;
  let target = 1;
  root.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const still = performance.now() - wheeled > STILL;
      wheeled = performance.now();
      if (still) {
        rested = true;
        target = flight.zoom.get();
      }
      if (!rested || flight.closing) return;
      // A trackpad's pinch comes as a wheel with Control held, in smaller steps.
      const by = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 16 : 1) * (event.ctrlKey ? 0.01 : 0.0025));
      target = Math.min(flight.most, Math.max(1, target * by));
      flight.zoomTo(target, { x: event.clientX, y: event.clientY }, true);
    },
    { passive: false, signal },
  );

  root.addEventListener(
    'keydown',
    (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || flight.closing) return;
      const zoom = flight.zoom.get();
      const by = (x: number, y: number) => () => flight.panTo(flight.pan.x.get() + x, flight.pan.y.get() + y);
      const act = {
        Escape: close,
        '+': () => flight.zoomTo(zoom * 1.5),
        '=': () => flight.zoomTo(zoom * 1.5),
        '-': () => flight.zoomTo(zoom / 1.5),
        '0': () => flight.zoomTo(1),
        ArrowLeft: by(120, 0),
        ArrowRight: by(-120, 0),
        ArrowUp: by(0, 120),
        ArrowDown: by(0, -120),
      }[event.key];
      // The keys that would scroll the page behind; on a button Space presses it.
      if (act || ['PageUp', 'PageDown', 'Home', 'End'].includes(event.key) || (event.key === ' ' && event.target === root))
        event.preventDefault();
      // Nor is a key the viewer answers one for a dialog the picture was opened from, which hears it through React.
      if (act) event.stopPropagation();
      act?.();
    },
    { signal },
  );
}
