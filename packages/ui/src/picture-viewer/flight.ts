import { animate, cancelFrame, frame, motionValue } from 'motion';
import { reducedMotion } from '../motion/core.ts';
import { pictureOf } from './picture-of.ts';

// A picture's way from its place in the page to the middle of the window and back, and what a hand does to it there. One
// number, `away`, goes from 0 (in the page) to 1 (open) and every pose is worked out from it, so closing half way through opening runs the
// spring the other way from where it is, at the speed it has. Zoom, pan and swipe are numbers of their own over the open
// pose, which `away` weighs out on the way home. A frame writes transforms, opacities and the picture's clip, and reads
// nothing but the window's scroll.

export interface Point {
  x: number;
  y: number;
}
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Critically damped: the picture arrives, it does not bounce. `away` rests far below Motion's own thresholds, as a
// hundredth of the way is several pixels here.
const rest = { restDelta: 0.0002, restSpeed: 0.002 };
const opening = { type: 'spring', visualDuration: 0.34, bounce: 0, ...rest } as const;
const closing = { type: 'spring', visualDuration: 0.28, bounce: 0, ...rest } as const;
const settling = { type: 'spring', visualDuration: 0.26, bounce: 0, restDelta: 0.001, restSpeed: 0.01 } as const;
/** The wheel's steps run into each other. */
const wheeling = { ...settling, visualDuration: 0.1 } as const;
const fading = { duration: 0.18, ease: 'easeOut' } as const;

/** The space around the open picture, and its corner. */
const GAP = 12;
const CORNER = 8;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const mix = (from: number, to: number, t: number) => from + (to - from) * t;
/** Past an end the hand meets more and more resistance, and never gets further than `give`. */
const soft = (value: number, low: number, high: number, give: number) => {
  const held = clamp(value, low, high);
  const over = Math.abs(value - held);
  return held + (Math.sign(value - held) * give * over) / (over + give * 1.8);
};

export interface FlightParts {
  /** A link around the picture, or the picture itself. */
  from: HTMLElement;
  root: HTMLElement;
  dim: HTMLElement;
  picture: HTMLElement;
  /** Holds Close's corner and the bar, if there is one, which fade together. */
  controls: HTMLElement;
  corner: HTMLElement;
  bar: HTMLElement | null;
  /** Whether a larger picture than the page's copy is coming, whose size is not known yet. */
  larger: boolean;
}

export class Flight {
  private readonly away = motionValue(0);
  /** The whole viewer's opacity: under reduced motion it fades in place. */
  private readonly fade = motionValue(1);
  readonly zoom = motionValue(1);
  readonly pan = { x: motionValue(0), y: motionValue(0) };
  readonly swipe = { x: motionValue(0), y: motionValue(0) };
  closing = false;
  /** How wide the picture shown is in its own pixels: a press zooms to those, within reason. */
  detail: number;
  private open: Box = { left: 0, top: 0, width: 1, height: 1 };
  /** Where the bar under the picture begins, or the window ends. */
  private floor = 0;
  /** In the page: the picture as drawn, what its box shows of it, and the box's corner, square where a bar covers the edge. */
  private place!: { picture: Box; shown: Box; radius: number; topRadius: number; bottomRadius: number; scrollY: number };
  private readonly parts: FlightParts;
  private readonly image: HTMLImageElement;
  private readonly reduced: boolean;
  private readonly values = [this.away, this.fade, this.zoom, this.pan.x, this.pan.y, this.swipe.x, this.swipe.y];

  /** Lives until `signal`, when the page has its picture back whatever was under way. */
  constructor(parts: FlightParts, signal: AbortSignal) {
    this.parts = parts;
    this.image = pictureOf(parts.from)!;
    this.detail = this.image.naturalWidth;
    this.reduced = reducedMotion(parts.from);
    this.layout();
    for (const value of this.values) value.on('change', this.later);
    addEventListener('resize', this.layout, { signal });
    addEventListener('scroll', this.later, { passive: true, signal });
    signal.addEventListener('abort', () => {
      for (const value of this.values) value.destroy();
      cancelFrame(this.draw);
      this.image.style.opacity = '';
    });
  }

  private readonly later = () => frame.render(this.draw);

  /** Reads the picture's place in the page: when it leaves, when it goes back and when the window changes size. */
  private measure() {
    const { from } = this.parts;
    const { naturalWidth, naturalHeight } = this.image;
    const box = from.getBoundingClientRect();
    // The image can run past its link's box, which cuts it: a tall picture in Compact shows its top.
    const own = this.image.getBoundingClientRect();
    const fit = getComputedStyle(this.image).objectFit === 'contain' ? Math.min : Math.max;
    const scale = fit(own.width / naturalWidth, own.height / naturalHeight);
    const width = naturalWidth * scale;
    const height = naturalHeight * scale;
    // The bars over the page at the window's edges cover some of it: the header and the page's bar, a phone's tabs and
    // the docked reply.
    const edges = (selector: string) =>
      [...document.querySelectorAll(selector)].filter((bar) => bar.checkVisibility()).map((bar) => bar.getBoundingClientRect());
    const top = clamp(Math.max(0, ...edges('.pb-top, .pb-frame-vh').map((bar) => bar.bottom)), box.top, box.bottom);
    const bottom = clamp(
      Math.min(innerHeight, ...edges('.pb-app__tabs, .pb-reply:not(.pb-reply--inline)').map((bar) => bar.top)),
      top,
      box.bottom,
    );
    const corner = (el: Element) => Number.parseFloat(getComputedStyle(el).borderTopLeftRadius);
    const radius = corner(from) || corner(this.image) || 0;
    this.place = {
      picture: { left: own.left + (own.width - width) / 2, top: own.top + (own.height - height) / 2, width, height },
      shown: { left: box.left, top, width: box.width, height: bottom - top },
      radius,
      topRadius: top > box.top ? 0 : radius,
      bottomRadius: bottom < box.bottom ? 0 : radius,
      scrollY,
    };
  }

  /**
   * The open size: the room over the bar, but a picture keeps its own size, or the page's if that is more. The larger
   * one's is not known before it loads, and the picture never changes size under the reader: four times the copy's.
   */
  private readonly layout = () => {
    this.measure();
    const { picture, corner, bar, larger } = this.parts;
    const { naturalWidth, naturalHeight } = this.image;
    this.floor = innerHeight - (bar?.offsetHeight ?? 0);
    const most = Math.max(larger ? 4 : 1, Math.min(this.place.picture.width, this.place.shown.width) / naturalWidth);
    const under = (ceiling: number): Box => {
      const room = { width: innerWidth - GAP * 2, height: this.floor - ceiling - GAP * 2 };
      const scale = Math.min(room.width / naturalWidth, room.height / naturalHeight, most);
      const width = Math.round(naturalWidth * scale);
      const height = Math.round(naturalHeight * scale);
      return { left: Math.round((innerWidth - width) / 2), top: Math.round(ceiling + GAP + (room.height - height) / 2), width, height };
    };
    this.open = under(0);
    // Only a picture that would run under Close is laid out below it.
    const end = corner.offsetTop + corner.offsetHeight;
    if (this.open.top < end && this.open.left + this.open.width > corner.offsetLeft) this.open = under(end);
    picture.style.width = `${this.open.width}px`;
    picture.style.height = `${this.open.height}px`;
    this.panTo(this.pan.x.get(), this.pan.y.get());
    this.draw();
  };

  /** The one place that writes the page while anything moves. */
  private readonly draw = () => {
    const { place, open, parts } = this;
    const away = this.reduced ? 1 : this.away.get();
    const back = 1 - away;
    const zoom = this.zoom.get();
    const swipe = this.swipe.y.get();
    // A swipe lets the page show through and takes the picture back a little.
    const pull = clamp(Math.abs(swipe) / (innerHeight * 0.6), 0, 1);
    const own = place.picture.width / open.width;
    const scale = mix(own, zoom * (1 - pull * 0.18), away);
    const from = place.picture;
    const drift = place.scrollY - scrollY;
    const x = mix(from.left + from.width / 2, open.left + open.width / 2 + this.pan.x.get() + this.swipe.x.get(), away);
    const y = mix(from.top + from.height / 2 + drift, open.top + open.height / 2 + this.pan.y.get() + swipe, away);
    parts.picture.style.transform = `translate3d(${x - open.width / 2}px, ${y - open.height / 2}px, 0) scale(${scale})`;
    // The page's crop and corners, in the picture's own pixels, open as it leaves. A box larger than its picture gives
    // negative insets, so its corners cut the picture only where the box's did.
    const { shown } = place;
    const insets = [
      shown.top - from.top,
      from.left + from.width - shown.left - shown.width,
      from.top + from.height - shown.top - shown.height,
      shown.left - from.left,
    ].map((inset) => `${(inset / own) * back}px`);
    const corner = (radius: number) => `${mix(radius, CORNER, away) / scale}px`;
    const [top, bottom] = [corner(place.topRadius), corner(place.bottomRadius)];
    parts.picture.style.clipPath = `inset(${insets.join(' ')} round ${top} ${top} ${bottom} ${bottom})`;
    parts.dim.style.opacity = String(clamp(away, 0, 1) * (1 - pull * 0.7));
    parts.controls.style.opacity = String(clamp((away - 0.35) / 0.65, 0, 1) * (1 - pull));
    parts.root.style.opacity = String(this.fade.get());
    parts.root.toggleAttribute('data-zoomed', zoom > 1.01);
    // Nearly home, the page under it takes the pointer again; until then a second press does not fall through to it.
    if (this.closing) parts.root.style.pointerEvents = away < 0.1 ? 'none' : '';
  };

  /** Leaves the page, its place there left empty (under reduced motion it stays, and the viewer fades in). Resolves at rest. */
  async enter() {
    if (this.reduced) {
      this.fade.jump(0);
      this.draw();
      await animate(this.fade, 1, fading);
      return;
    }
    // Not `visibility`, which would keep focus from a picture that is its own button.
    this.image.style.opacity = '0';
    await animate(this.away, 1, opening);
  }

  /** Goes home from wherever it is: half open, zoomed or in the hand. Resolves once the page has its picture back. */
  async leave() {
    this.closing = true;
    if (this.reduced) {
      await animate(this.fade, 0, fading);
      return;
    }
    // The page may have moved behind it. A place the window no longer shows is brought back into it first, under the dim.
    // Turning half way, `draw` follows the scroll.
    if (this.away.get() > 0.999) {
      const box = this.parts.from.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight) this.parts.from.scrollIntoView({ block: 'center', behavior: 'instant' });
      this.measure();
    }
    for (const value of [this.pan.x, this.pan.y, this.swipe.x, this.swipe.y]) void animate(value, 0, settling);
    void animate(this.zoom, 1, settling);
    await animate(this.away, 0, closing);
    this.image.style.opacity = '';
    // The page's own picture is drawn under this one before this one goes.
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }

  // ---------- the hand ----------

  /** How far a press zooms, and the most a pinch, the wheel and the keyboard give. */
  get step() {
    return clamp(this.detail / this.open.width, 2, 3.5);
  }
  get most() {
    return Math.max(5, this.step * 1.6);
  }

  private get middle(): Point {
    return { x: this.open.left + this.open.width / 2, y: this.open.top + this.open.height / 2 };
  }

  /** How far the picture pans at a zoom: until its edges meet the window's, or a bar's at the bottom. */
  private ends(axis: 'x' | 'y', zoom = this.zoom.get()): [number, number] {
    const [middle, size, whole] =
      axis === 'x' ? [this.middle.x, this.open.width, innerWidth] : [this.middle.y, this.open.height, this.floor];
    const half = (size * zoom) / 2;
    return [Math.min(0, whole - middle - half), Math.max(0, half - middle)];
  }

  /** Zooms about a point of the window, its middle without one, and stays inside the ends. */
  zoomTo(zoom: number, at: Point = { x: innerWidth / 2, y: innerHeight / 2 }, wheel = false) {
    const next = clamp(zoom, 1, this.most);
    const by = next / this.zoom.get();
    const around = (axis: 'x' | 'y') => {
      const from = at[axis] - this.middle[axis];
      return clamp(from - (from - this.pan[axis].get()) * by, ...this.ends(axis, next));
    };
    this.move(
      [
        [this.zoom, next],
        [this.pan.x, around('x')],
        [this.pan.y, around('y')],
      ],
      wheel ? wheeling : settling,
    );
  }

  private move(to: [typeof this.zoom, number][], spring: typeof settling | typeof wheeling = settling) {
    for (const [value, target] of to)
      if (this.reduced) value.jump(target);
      else void animate(value, target, spring);
  }

  /** Pans to where it is held, inside the ends. */
  panTo(x: number, y: number) {
    this.move([
      [this.pan.x, clamp(x, ...this.ends('x'))],
      [this.pan.y, clamp(y, ...this.ends('y'))],
    ]);
  }

  /** Follows a drag across a zoomed picture. */
  drag(x: number, y: number) {
    this.pan.x.set(soft(x, ...this.ends('x'), 120));
    this.pan.y.set(soft(y, ...this.ends('y'), 120));
  }

  /** Follows two fingers from where they began: what was between them stays between them. */
  pinch(start: { zoom: number; pan: Point; middle: Point }, now: Point, by: number) {
    const zoom = soft(start.zoom * by, 1, this.most, 0.6);
    this.zoom.set(zoom);
    for (const axis of ['x', 'y'] as const)
      this.pan[axis].set(now[axis] - this.middle[axis] - ((start.middle[axis] - this.middle[axis] - start.pan[axis]) * zoom) / start.zoom);
  }

  /** The hand let go of a drag or a pinch about `at`: it runs on a little and settles inside the ends. */
  release(at: Point) {
    const zoom = this.zoom.get();
    if (zoom < 1 || zoom > this.most) return this.zoomTo(zoom, at);
    this.panTo(this.pan.x.get() + this.pan.x.getVelocity() * 0.18, this.pan.y.get() + this.pan.y.getVelocity() * 0.18);
  }

  /** Follows a swipe, but upwards against resistance. */
  swipeTo(x: number, y: number) {
    this.swipe.x.set(x);
    this.swipe.y.set(soft(y, 0, Number.POSITIVE_INFINITY, 90));
  }

  /** A swipe let go: true when it was far or fast enough down to close, else it goes back. */
  releaseSwipe(): boolean {
    const speed = this.swipe.y.getVelocity();
    const down = this.swipe.y.get();
    if (speed > -100 && (down > 110 || (down > 24 && speed > 550))) return true;
    this.move([
      [this.swipe.x, 0],
      [this.swipe.y, 0],
    ]);
    return false;
  }
}
