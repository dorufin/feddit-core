import { useCallback, useEffect, useRef, type RefObject } from 'react';

const isTextField = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && target.matches('input, textarea, [contenteditable]');

/**
 * Keeps what is typed on the site there: a sealed page whose code takes the focus out of one of the site's text fields
 * gives it back, unless the reader left the field with Tab, by pressing something else, or by a press in the page, for
 * which the answer is to be called.
 */
export function useHeldField(frame: RefObject<HTMLIFrameElement | null>): () => void {
  const field = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const hold = (target: EventTarget | null) => {
      field.current = isTextField(target) ? target : null;
    };
    const went = ({ target }: Event) => hold(target);
    const tabbed = ({ key }: KeyboardEvent) => {
      if (key === 'Tab') field.current = null;
    };
    const giveBack = () => {
      if (field.current?.isConnected && document.activeElement === frame.current) field.current.focus({ preventScroll: true });
    };
    // Chromium tells of it by the window's blur, and only after that event does the field really take the focus again.
    // Firefox tells of it by the field's own focusout, and only within it.
    const blurred = () => setTimeout(giveBack);
    // The code box, while the preview beside it is drawn again.
    hold(document.activeElement);
    window.addEventListener('focusin', went, true);
    window.addEventListener('keydown', tabbed, true);
    window.addEventListener('pointerdown', went, true);
    window.addEventListener('blur', blurred);
    window.addEventListener('focusout', giveBack, true);
    return () => {
      window.removeEventListener('focusin', went, true);
      window.removeEventListener('keydown', tabbed, true);
      window.removeEventListener('pointerdown', went, true);
      window.removeEventListener('blur', blurred);
      window.removeEventListener('focusout', giveBack, true);
    };
  }, [frame]);
  return useCallback(() => {
    field.current = null;
    // Where the press was told only after the field took the focus back.
    if (document.activeElement !== frame.current) frame.current?.focus({ preventScroll: true });
  }, [frame]);
}
