import { Component, type ReactNode, type RefObject } from 'react';
import { play, settle, timing } from './core.ts';

// Rows that change places in a list, when a person moves one (by a button, a menu, a key or a drag): each glides from
// where it was seen to its new place, on Mux's interaction spring, with transform alone. The list is measured just
// before React changes the page and again just after, so a press while rows still move goes on from where they are
// seen, and it makes no difference whether the new order comes at once or with the page's data later.

type Rows = Iterable<Element> | null | undefined;

/** The rows a person is moving, the one that leads them first; null while nobody is. Asked for once the list is drawn. */
export type Moved = RefObject<(() => Rows) | null>;

export interface ReorderProps {
  /** What the list shows, in its order: rows glide when this changes. */
  order: string;
  /** Every row of the list, all children of one element. */
  rows: () => Rows;
  /**
   * Set just before a move; the next change of `order` glides, and clears it. Any other change (the page's first
   * draw, another tab's, an addition) is simply drawn. Moved rows pass over the others; one that was not drawn before
   * comes out from behind the leading one.
   */
  moved: Moved;
  /** What the rows are ordered by, where a person may choose: another choice glides them too. */
  by?: string;
  /** Whether the page scrolls to the new place of the moved `row` when that is out of view (it does by default). */
  follow?: (row: HTMLElement) => boolean;
  /** The row a pointer holds, which stays where the pointer puts it (its own inline transform) while the others glide. */
  held?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

type Place = { x: number; y: number };
/** Where a row is seen, from the top left of its list, so that a scroll or a change above the list does not count. */
function placeOf(row: HTMLElement): Place {
  const box = row.getBoundingClientRect();
  const list = row.parentElement!.getBoundingClientRect();
  return { x: box.left - list.left, y: box.top - list.top };
}

const elements = (rows: Rows) => [...(rows ?? [])].filter((row) => row instanceof HTMLElement);

/** Says how a row is drawn while it moves (reorder.css): the leading row, one moving with it, or one making room. */
const mark = 'data-gliding';
// Each row's latest glide, so that one it has taken over does not take its mark away.
const latest = new WeakMap<Element, symbol>();

/** Draws its children, and glides the rows of the list in them as ReorderProps says. A class: only one may measure before React's changes. */
export class Reorder extends Component<ReorderProps> {
  override getSnapshotBeforeUpdate(before: ReorderProps): Map<Element, Place> | null {
    const { order, rows, moved, by } = this.props;
    if (order === before.order || (!moved.current && by === before.by)) return null;
    return new Map(elements(rows()).map((row) => [row, placeOf(row)]));
  }

  override componentDidUpdate(_props: ReorderProps, _state: unknown, before: Map<Element, Place> | null) {
    if (!before) return;
    const held = this.props.held?.current ?? null;
    const moving = elements(this.props.moved.current?.());
    // A drag goes on moving the same rows until it ends.
    if (!held) this.props.moved.current = null;
    const rows = elements(this.props.rows()).filter((row) => row !== held);
    for (const row of rows) {
      settle(row);
      row.removeAttribute(mark);
      latest.delete(row);
    }
    held?.setAttribute(mark, 'lead');
    const lead = moving[0];
    // Focus stays with the row, which a glide would have the browser look for where it was.
    if (lead && !held && (this.props.follow?.(lead) ?? true)) lead.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const spring = rows[0] ? timing('interaction', rows[0]) : null;
    if (!spring) return;
    const after = rows.map(placeOf);
    rows.forEach((row, index) => {
      const from = before.get(row) ?? (lead && moving.includes(row) ? before.get(lead) : undefined);
      const to = after[index];
      if (!from || !to) return;
      const [x, y] = [from.x - to.x, from.y - to.y];
      if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) return;
      const glide = Symbol();
      latest.set(row, glide);
      row.setAttribute(mark, row === lead ? 'lead' : moving.includes(row) ? 'with' : '');
      void play(row, { transform: [`translate(${x}px, ${y}px)`, 'translate(0px, 0px)'] }, spring.spring, spring.settle).then(() => {
        if (latest.get(row) === glide) row.removeAttribute(mark);
      });
    });
  }

  override render() {
    return this.props.children;
  }
}
