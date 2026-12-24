import { useCallback, useEffect, useRef } from 'react';

const isTextField = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && target.matches('input, textarea, [contenteditable]');

/**
 * For the editor, whose preview is drawn again after each pause in typing: a page whose code takes the focus out of a
 * text field gives it back, unless the reader left the field with Tab, by pressing something else, or by a press in the
 * page, for which the answer is to be called with its frame.
 */
export function useHeldField(): (frame: HTMLIFrameElement) => void {
  const field = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // Whether it was given back since the last key or press on the site.
    let given = false;
    const hold = (target: EventTarget | null) => {
      field.current = isTextField(target) ? target : null;
    };
    const went = ({ target }: Event) => hold(target);
    const pressed = (event: Event) => {
      given = false;
      hold(event.target);
    };
    const typed = ({ key }: KeyboardEvent) => {
      given = false;
      if (key === 'Tab') field.current = null;
    };
    const giveBack = ({ type }: Event) => {
      const held = field.current;
      const frame = document.activeElement;
      if (!held?.isConnected || !(frame instanceof HTMLIFrameElement)) return;
      // A press in a form the page embeds is told to nobody, and in Firefox one in the page only later: the second in a
      // row with the pointer there is the reader's.
      if (given && type !== 'message' && frame.matches(':hover')) {
        field.current = null;
        return;
      }
      given = true;
      // The window first: Firefox may think the field has the focus still, and do nothing.
      window.focus();
      held.focus({ preventScroll: true });
    };
    // Chromium tells of it by the window's blur, and only after that event does the field really take the focus again.
    // Firefox tells of it by the field's own focusout, and only within it, or for a page just drawn not at all: then the
    // page's first messages do.
    const blurred = (event: Event) => setTimeout(() => giveBack(event));
    hold(document.activeElement);
    window.addEventListener('focusin', went, true);
    window.addEventListener('keydown', typed, true);
    window.addEventListener('pointerdown', pressed, true);
    window.addEventListener('blur', blurred);
    window.addEventListener('focusout', giveBack, true);
    window.addEventListener('message', giveBack);
    return () => {
      window.removeEventListener('focusin', went, true);
      window.removeEventListener('keydown', typed, true);
      window.removeEventListener('pointerdown', pressed, true);
      window.removeEventListener('blur', blurred);
      window.removeEventListener('focusout', giveBack, true);
      window.removeEventListener('message', giveBack);
    };
  }, []);
  return useCallback((frame) => {
    field.current = null;
    // Where the press was told only after the field took the focus back.
    if (document.activeElement !== frame) frame.focus({ preventScroll: true });
  }, []);
}
