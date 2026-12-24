import { useCallback, useEffect, useRef, type RefObject } from 'react';

/** How long a press lets a page open something: the browsers' own time for one (Chromium and Firefox: 5 s). */
const PRESS_MS = 5_000;
/** Everything that counts as a press: a mouse as it goes down, a finger as it leaves, and any key. */
const presses = ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const;
const textFields = 'input, textarea, [contenteditable]';

const never = -Infinity;
const pressCounts = () => navigator.userActivation?.isActive === true;

/** Whether some press still counts, and the focus is in `frame`. By itself no proof of a press there: a page can take the focus. */
export const pressedIn = (frame: HTMLIFrameElement | null) => document.activeElement === frame && pressCounts();

/**
 * Opens what the page in `frame` asks for, once for each press inside it. A press anywhere on the site counts for the
 * frame too, as one in the frame does for the site, and only Chromium tells them apart (the message's own
 * `userActivation`, which the browser fills in). Elsewhere, and after an opening, an earlier press may be the one that
 * still counts: the page then waits until it no longer does, and opens only if the reader pressed in it since.
 *
 * Also keeps what is typed on the site there: a page that takes the focus out of one of its text fields, without a
 * press or Tab that would have moved it, gives it back. From anywhere else it may take it, as a screen reader moves the
 * focus into a page the same way; a key the reader then presses is, to every browser, one pressed in the page.
 */
export function useOpening(frame: RefObject<HTMLIFrameElement | null>) {
  /** When the site around the frame was last pressed, typed on and left with Tab, when the pointer went onto the frame (never while it is elsewhere), and up to when no press counts for the page. */
  const last = useRef({ site: never, typed: never, tab: never, over: never, used: never });
  const field = useRef<HTMLElement | null>(null);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const at = last.current;
    const note = (event?: Event) => {
      at.site = performance.now();
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key === 'Tab') at.tab = at.site;
      else at.typed = at.site;
    };
    const point = (event: PointerEvent) => {
      at.over = event.target === frame.current ? performance.now() : never;
    };
    const hold = (target: EventTarget | null) => {
      field.current = target instanceof HTMLElement && target.matches(textFields) ? target : null;
    };
    const focus = ({ target }: FocusEvent) => hold(target);
    // The focus left the site's own window: into the frame, or out of the browser.
    const left = () => {
      const now = performance.now();
      if (!frame.current || document.activeElement !== frame.current || !field.current?.isConnected) return;
      const pressed = pressCounts() && (now - at.site >= PRESS_MS || at.over > at.typed || matchMedia('(hover: none)').matches);
      if (pressed || now - at.tab < 1_000) return;
      at.used = now;
      field.current.focus({ preventScroll: true });
    };
    // What came before this frame was here to note it: the press that led to it, and typing that goes on as it is drawn.
    if (pressCounts()) note();
    hold(document.activeElement);
    if (field.current) at.typed = at.site;
    for (const press of presses) window.addEventListener(press, note, true);
    window.addEventListener('pointerover', point, true);
    window.addEventListener('focusin', focus, true);
    window.addEventListener('blur', left);
    return () => {
      for (const press of presses) window.removeEventListener(press, note, true);
      window.removeEventListener('pointerover', point, true);
      window.removeEventListener('focusin', focus, true);
      window.removeEventListener('blur', left);
      clearTimeout(waiting.current);
    };
  }, [frame]);

  return useCallback(
    (event: MessageEvent, open: () => void) => {
      const attempt = (inFrame: boolean) => {
        clearTimeout(waiting.current);
        if (!pressedIn(frame.current)) return;
        const { site, used } = last.current;
        const wait = Math.max(inFrame ? never : site, used) + PRESS_MS - performance.now();
        if (wait > 0) {
          waiting.current = setTimeout(() => attempt(false), wait);
          return;
        }
        open();
        // A new tab uses the press up in the browser itself, so one that counts after it is another.
        if (pressCounts()) last.current.used = performance.now();
      };
      attempt((event as MessageEvent & { userActivation?: UserActivation | null }).userActivation?.isActive === true);
    },
    [frame],
  );
}
