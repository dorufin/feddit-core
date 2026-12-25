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
 * does not make the window smaller. Then calls `changed`: now, and whenever what is shown changes, with how much and whether
 * the keyboard is coming up. A phone's address bar changes the window too, as the reader scrolls: a keyboard covers far more
 * than that bar, however small the steps it is reported in, and the last of them follow soon. Returns what ends it.
 */
export function watchKeyboard(changed?: (keyboard: number, coming: boolean) => void): () => void {
  let from = 0;
  let last = 0;
  let coming = -Infinity;
  const measure = () => {
    const keyboard = covered();
    const now = performance.now();
    if (keyboard - from > 100) coming = now;
    const comes = keyboard > last && now - coming < 500;
    from = comes ? keyboard : Math.min(from, keyboard);
    last = keyboard;
    tellFrame('--pb-keyboard', keyboard);
    changed?.(keyboard, comes);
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
