import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type { NameCardControl, NameCards, NameCardTarget } from './name-card.tsx';
import { PreviewTrigger } from './preview-trigger.tsx';

// Mux's PreviewTrigger around a name's link (name-card.tsx loads this once the page has hydrated on a
// device that can hover). Mux's delays: 600ms to open on hover or keyboard focus, 200ms to close, and
// the safe area between the name and the card. Four things are the app's:
//  - The card's menu is a popup of its own, outside the card, so the card would close while the menu
//    is open. A close asked for meanwhile waits; once the menu closes, the card closes at the next
//    pointer move outside it and its name, unless focus came back into it.
//  - React Aria opens a preview on a long press on a touch screen. Here a touch only follows the link,
//    as on a phone, so an opening that follows a touch is refused.
//  - Escape inside the card closes it and puts focus back on the name, which stays closed until focus
//    leaves it (React Aria handles Escape on the name itself, and the menu's own Escape closes the menu).
//  - React Aria keeps one registry for tooltips and previews, so a moderator's Tooltip opening inside the
//    card closes the card, and takes the card out of the registry, so another name's card would no longer
//    close it. The close asked for while the pointer or keyboard focus is on a moderator is refused (the card
//    closes once the pointer is away or focus leaves it), and a card that opens closes the one open before.
//    Can go once Mux keeps a preview open for its own tooltips.

let lastPointer: string = 'mouse';
/** Closes the card that is open, so a card opening on another name replaces it (see the registry above). */
let closeOpenCard: (() => void) | null = null;
/** In the card, the moderator link under the pointer or, by keyboard, focused: its Tooltip is what asks the card to close. */
const tooltipTrigger = '.pb-name-card__mod';
let watching = false;
/** Notes how the reader last pointed (touch, a mouse or pen, or the keyboard), once per page. */
function watchPointer() {
  if (watching) return;
  watching = true;
  const note = (event: PointerEvent) => {
    lastPointer = event.pointerType;
  };
  window.addEventListener('pointerdown', note, true);
  window.addEventListener('pointermove', note, true);
  window.addEventListener('keydown', () => (lastPointer = 'keyboard'), true);
}

export default function NameCardPreview({
  target,
  label,
  cards,
  children,
}: {
  target: NameCardTarget;
  label: string;
  cards: NameCards;
  children: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const menu = useRef({ open: false, closeAsked: false });
  const away = useRef<(() => void) | null>(null);
  /** Focus was put back on the name by Escape: a keyboard opening waits until focus has left it. */
  const quiet = useRef(false);

  useEffect(watchPointer, []);
  useEffect(() => () => away.current?.(), []);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    closeOpenCard = close;
    return () => {
      if (closeOpenCard === close) closeOpenCard = null;
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      const popover = card.current;
      // The menu's own Escape closes the menu alone. Listened for before React Aria, which stops the event.
      if (event.key !== 'Escape' || menu.current.open || !popover || !(event.target instanceof Node) || !popover.contains(event.target))
        return;
      event.preventDefault();
      const name = popover.id ? document.querySelector<HTMLElement>(`[aria-controls="${popover.id}"]`) : null;
      setOpen(false);
      if (!name) return;
      quiet.current = true;
      name.addEventListener('blur', () => (quiet.current = false), { once: true });
      name.focus();
    };
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, [open]);

  const { control, closeWhenAway } = useMemo(() => {
    /** Closes the card at the next pointer move outside it and its name, unless focus is in it. */
    const closeWhenAway = () => {
      const popover = card.current;
      if (!popover || popover.contains(document.activeElement)) return;
      const move = (event: PointerEvent) => {
        const node = event.target instanceof Element ? event.target : null;
        const name = popover.id ? document.querySelector(`[aria-controls="${popover.id}"]`) : null;
        if (node && (popover.contains(node) || name?.contains(node))) return;
        stop();
        setOpen(false);
      };
      const stop = () => {
        document.removeEventListener('pointermove', move, true);
        away.current = null;
      };
      away.current?.();
      document.addEventListener('pointermove', move, true);
      away.current = stop;
    };
    const control: NameCardControl = {
      close: () => {
        menu.current = { open: false, closeAsked: false };
        away.current?.();
        setOpen(false);
      },
      menuOpenChange: (isOpen) => {
        const asked = menu.current.closeAsked;
        menu.current = { open: isOpen, closeAsked: false };
        if (!isOpen && asked) closeWhenAway();
      },
    };
    return { control, closeWhenAway };
  }, []);

  function openChange(next: boolean) {
    if (next) {
      if (lastPointer === 'touch' || (quiet.current && lastPointer === 'keyboard')) return;
      away.current?.();
      closeOpenCard?.();
      setOpen(true);
    } else if (menu.current.open) {
      menu.current.closeAsked = true;
    } else if (
      card.current?.querySelector(`${tooltipTrigger}:hover`) ||
      (lastPointer === 'keyboard' && card.current?.querySelector(`${tooltipTrigger}:focus`))
    ) {
      // A moderator's Tooltip opening (see the registry above): the card stays until the pointer is away or focus leaves.
      closeWhenAway();
    } else {
      away.current?.();
      setOpen(false);
    }
  }

  return (
    <PreviewTrigger
      ref={card}
      trigger={children}
      open={open}
      onOpenChange={openChange}
      placement="bottom-start"
      className="pb-name-card"
      aria-label={label}
    >
      <cards.Card target={target} control={control} />
    </PreviewTrigger>
  );
}
