import { useEffect } from 'react';

/** Tells the frame (web/src/shell/shell.css) a size it keeps what has focus clear of. */
export const tellFrame = (name: '--pb-keyboard' | '--pb-reply-height' | '--pb-room', size: number) =>
  document.documentElement.style.setProperty(name, `${Math.round(size)}px`);

/** How much of the window's foot a phone's keyboard covers. A pinch zoom makes the visual viewport smaller too, and is no keyboard. */
function covered(): number {
  const shown = window.visualViewport;
  return shown && shown.scale === 1 ? Math.max(0, window.innerHeight - shown.height - shown.offsetTop) : 0;
}

let watching = 0;

/**
 * Tells the frame how much of the window's foot the keyboard covers (`--pb-keyboard`), for what stands on it: the keyboard
 * does not make the window smaller. Then calls `changed` with it: now, and whenever what is shown changes. Returns what ends it.
 */
export function watchKeyboard(changed?: (keyboard: number) => void): () => void {
  const measure = () => {
    const keyboard = covered();
    tellFrame('--pb-keyboard', keyboard);
    changed?.(keyboard);
  };
  watching += 1;
  measure();
  // A phone with its keyboard up also pans what it shows, without changing its size.
  window.visualViewport?.addEventListener('resize', measure);
  window.visualViewport?.addEventListener('scroll', measure);
  return () => {
    window.visualViewport?.removeEventListener('resize', measure);
    window.visualViewport?.removeEventListener('scroll', measure);
    watching -= 1;
    if (watching === 0) tellFrame('--pb-keyboard', 0);
  };
}

/** watchKeyboard while the calling page is shown. */
export function useKeyboardRoom(): void {
  useEffect(() => watchKeyboard(), []);
}
