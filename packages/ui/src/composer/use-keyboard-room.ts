import { useEffect } from 'react';

/**
 * While the calling page is shown, tells the frame how much of the window's foot a phone's keyboard covers
 * (`--pb-keyboard`, web/src/shell/shell.css), for a bar that stands on it: the keyboard does not make the window smaller.
 */
export function useKeyboardRoom(): void {
  useEffect(() => {
    const shown = window.visualViewport;
    if (!shown) return;
    const tell = (size: number) => document.documentElement.style.setProperty('--pb-keyboard', `${Math.round(size)}px`);
    // A pinch zoom makes the visual viewport smaller too, and is no keyboard.
    const measure = () => tell(shown.scale === 1 ? Math.max(0, window.innerHeight - shown.height - shown.offsetTop) : 0);
    measure();
    shown.addEventListener('resize', measure);
    shown.addEventListener('scroll', measure);
    return () => {
      shown.removeEventListener('resize', measure);
      shown.removeEventListener('scroll', measure);
      tell(0);
    };
  }, []);
}
