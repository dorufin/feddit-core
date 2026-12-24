import { topGroup, type SidebarLayout } from '@feddit-core/schema/sidebar';
import { settle } from '@feddit-core/ui/motion/core.ts';
import type { Moved } from '@feddit-core/ui/motion/reorder';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { find, groupsOf, movedTo, removed, sectionsGroup } from './draft.ts';

// Dragging a row or section of the editor's list by its handle, with a mouse, touch or a pen. The held row follows the
// pointer, and the list itself reorders under it, from the layout as it was when the drag began; only the drop changes
// the draft. The other rows glide aside, and the held one into its place at the end (motion/reorder.tsx, which draws
// the list's changes).

/** How far the pointer goes before a press becomes a drag, in pixels. */
const DRAG_FROM_PX = 4;
/** Within this much of the scrolling area's top or bottom the list scrolls, faster the closer the pointer is: more than
 * the bars that cover the page's top and bottom. */
const SCROLL_EDGE_PX = 72;
const SCROLL_PX_PER_MS = 0.6;

/** A place the dragged row may go, and where its top edge would be, from the list's. */
type Slot = { group: string; index: number; top: number };
export type DropPlace = Pick<Slot, 'group' | 'index'>;

/** Each row's height, and with what is under it (an empty section's Add link). */
type Heights = ReadonlyMap<string, { row: number; whole: number }>;

function measure(list: HTMLElement): Heights {
  const heights = new Map<string, { row: number; whole: number }>();
  for (const row of list.querySelectorAll<HTMLElement>('[data-id]'))
    heights.set(row.dataset.id!, { row: row.getBoundingClientRect().height, whole: row.parentElement!.getBoundingClientRect().height });
  return heights;
}

/**
 * Every place `id` may go. Worked out from the other rows' heights alone, so an answer does not depend on where the
 * dragged row is now, and rows of different heights never flip back and forth under a still pointer.
 */
function slotsOf(layout: SidebarLayout, id: string, heights: Heights): Slot[] {
  const rest = removed(layout, id);
  const whole = (each: string) => heights.get(each)?.whole ?? 0;
  const slots: Slot[] = [];
  let top = 0;
  if (find(layout, id)?.kind === 'section') {
    for (const entry of rest.top) top += whole(entry.id);
    rest.sections.forEach((section, index) => {
      slots.push({ group: sectionsGroup, index, top });
      top += whole(section.id) + section.items.reduce((sum, entry) => sum + whole(entry.id), 0);
    });
    return [...slots, { group: sectionsGroup, index: rest.sections.length, top }];
  }
  for (const group of groupsOf(rest)) {
    const heading = group.id === topGroup ? undefined : heights.get(group.id);
    top += heading?.row ?? 0;
    group.items.forEach((entry, index) => {
      slots.push({ group: group.id, index, top });
      top += whole(entry.id);
    });
    slots.push({ group: group.id, index: group.items.length, top });
    if (heading) top += heading.whole - heading.row;
  }
  return slots.filter((slot) => movedTo(layout, id, slot.group, slot.index) !== null);
}

/** The list items of `id`: a row's own, or a section's heading and then its rows (those drawn). */
export const itemsOf = (list: HTMLElement | null, id: string) =>
  [...(list?.children ?? [])].filter((item) => item instanceof HTMLElement && (item.dataset.item === id || item.dataset.within === id));

/** What scrolls `list`: the nearest scrolling box around it, else the page. */
function scrollerOf(list: HTMLElement): { box: Element; top: () => number; bottom: () => number } {
  for (let box = list.parentElement; box && box !== document.body; box = box.parentElement) {
    const around = box;
    if (/auto|scroll/.test(getComputedStyle(box).overflowY))
      return { box, top: () => around.getBoundingClientRect().top, bottom: () => around.getBoundingClientRect().bottom };
  }
  return { box: document.scrollingElement ?? document.documentElement, top: () => 0, bottom: () => window.innerHeight };
}

/**
 * Drags the rows of `list` (its `li`s hold an element with `data-id`). `press` is a handle's pointer down; `drag` is
 * the row held and the layout to draw meanwhile, null when none is. `onEnd` runs once a drag ends, with where the row
 * was dropped, or null when Escape or a lost pointer put it back. `moved` is the list's Reorder's; `held` is for it too.
 */
export function useRowDrag(
  list: RefObject<HTMLElement | null>,
  layout: SidebarLayout,
  moved: Moved,
  onEnd: (id: string, place: DropPlace | null) => void,
) {
  const [drag, setDrag] = useState<{ id: string; layout: SidebarLayout } | null>(null);
  const held = useRef<HTMLElement | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const press = (id: string, event: ReactPointerEvent) => {
    const box = list.current;
    const [item] = itemsOf(box, id);
    if (!box || !(item instanceof HTMLElement) || stop.current || event.button !== 0 || !event.isPrimary) return;
    const { pointerId, clientX: startX, clientY: startY } = event;
    const grab = startY - item.getBoundingClientRect().top;
    const listening = new AbortController();
    let dragging: { slots: Slot[]; at: Slot; scroller: ReturnType<typeof scrollerOf> } | null = null;
    let pointerY = startY;
    let frame = 0;

    /** Draws the row where the pointer holds it, and the list with it in the place nearest there. */
    const follow = () => {
      if (!dragging) return;
      const top = pointerY - grab - box.getBoundingClientRect().top - box.clientTop;
      const at = dragging.slots.reduce((near, slot) => (Math.abs(slot.top - top) < Math.abs(near.top - top) ? slot : near));
      if (at !== dragging.at) {
        dragging.at = at;
        // Drawn before the row is put back under the pointer, which is from its new place.
        flushSync(() => setDrag({ id, layout: movedTo(layout, id, at.group, at.index) ?? layout }));
      }
      // No further than the list's ends: past them the box that scrolls would cut it off, and grow by it.
      const within = Math.max(0, Math.min(top, box.clientHeight - item.offsetHeight));
      item.style.transform = `translateY(${within - at.top}px)`;
    };

    /** Scrolls while the pointer is near an edge and there is more of the list past it. */
    const scroll = (last: number) => {
      frame = requestAnimationFrame((now) => {
        frame = 0;
        if (!dragging) return;
        const { scroller } = dragging;
        const [top, bottom] = [scroller.top(), scroller.bottom()];
        const { top: listTop, bottom: listBottom } = box.getBoundingClientRect();
        const above = listTop < top + SCROLL_EDGE_PX ? pointerY - (top + SCROLL_EDGE_PX) : 0;
        const below = listBottom > bottom - SCROLL_EDGE_PX ? pointerY - (bottom - SCROLL_EDGE_PX) : 0;
        const past = above < 0 ? above : Math.max(0, below);
        if (past === 0) return;
        const speed = Math.max(-1, Math.min(1, past / SCROLL_EDGE_PX)) * SCROLL_PX_PER_MS;
        // At most a few frames' worth, should one come late; at least a pixel, which every browser scrolls by.
        const step = speed * Math.max(1, Math.min(50, now - last));
        const before = scroller.box.scrollTop;
        scroller.box.scrollBy({ top: Math.sign(step) * Math.max(1, Math.abs(step)), behavior: 'instant' });
        if (scroller.box.scrollTop !== before) scroll(now);
      });
    };

    const end = (dropped: boolean) => {
      listening.abort();
      cancelAnimationFrame(frame);
      stop.current = null;
      if (!dragging) return;
      const { at } = dragging;
      dragging = null;
      held.current = null;
      if (box.hasPointerCapture(pointerId)) box.releasePointerCapture(pointerId);
      onEnd(id, dropped ? { group: at.group, index: at.index } : null);
      setDrag(null);
    };
    stop.current = () => end(false);

    const { signal } = listening;
    const ours = (then: (event: PointerEvent) => unknown) => (event: PointerEvent) => event.pointerId === pointerId && then(event);
    window.addEventListener(
      'pointermove',
      ours(({ clientX, clientY }) => {
        pointerY = clientY;
        if (!dragging) {
          if (Math.hypot(clientX - startX, clientY - startY) < DRAG_FROM_PX) return;
          const found = find(layout, id);
          const slots = slotsOf(layout, id, measure(box));
          const group = found?.kind === 'entry' ? found.group : sectionsGroup;
          const at = slots.find((slot) => slot.group === group && slot.index === found?.index);
          if (!at) return end(false);
          dragging = { slots, at, scroller: scrollerOf(box) };
          // The list keeps the pointer: the handle moves in the document with its row, and would lose it.
          box.setPointerCapture(pointerId);
          settle(item);
          held.current = item;
          moved.current = () => itemsOf(box, id);
          flushSync(() => setDrag({ id, layout }));
        }
        follow();
        if (!frame) scroll(performance.now());
      }),
      { signal },
    );
    // However the list scrolls (at an edge, or by the wheel), what is under a still pointer changes.
    window.addEventListener('scroll', follow, { signal, capture: true, passive: true });
    window.addEventListener(
      'pointerup',
      ours(() => end(true)),
      { signal },
    );
    window.addEventListener(
      'pointercancel',
      ours(() => end(false)),
      { signal },
    );
    box.addEventListener(
      'lostpointercapture',
      // Its own: a touch is at first the handle's, and that ending as the list takes it comes past here too.
      ours((event) => event.target === box && end(false)),
      { signal },
    );
    window.addEventListener(
      'keydown',
      (event) => {
        if (!dragging || event.key !== 'Escape') return;
        // Escape is the drag's alone, not also a dialog's around the list.
        event.preventDefault();
        event.stopImmediatePropagation();
        end(false);
      },
      { signal, capture: true },
    );
  };

  return { drag, press, held };
}
