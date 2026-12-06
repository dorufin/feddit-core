import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type { NameCardControl, NameCards, NameCardTarget } from './name-card.tsx';
import { PreviewTrigger } from './preview-trigger.tsx';

// Mux's PreviewTrigger around a name's link (name-card.tsx loads this once the page has hydrated on a
// device that can hover). Mux's delays: 600ms to open on hover or keyboard focus, 200ms to close, and
// the safe area between the name and the card. Three things are the app's:
//  - The card's menu is a popup of its own, outside the card, so the card would close while the menu
//    is open. A close asked for meanwhile waits; once the menu closes, the card closes at the next
//    pointer move outside it and its name, unless focus came back into it.
//  - React Aria opens a preview on a long press on a touch screen. Here a touch only follows the link,
//    as on a phone, so an opening that follows a touch is refused.
//  - Escape inside the card closes it and puts focus back on the name, which stays closed until focus
//    leaves it (React Aria handles Escape on the name itself, and the menu's own Escape closes the menu).

let lastPointer: string = 'mouse';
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

  const control = useMemo<NameCardControl>(() => {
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
    return {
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
  }, []);

  function openChange(next: boolean) {
    if (next) {
      if (lastPointer === 'touch' || (quiet.current && lastPointer === 'keyboard')) return;
      away.current?.();
      setOpen(true);
    } else if (menu.current.open) {
      menu.current.closeAsked = true;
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
