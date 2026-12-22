// The browser's Back while a picture is open. The router reads the feed again on any popstate it hears, so the viewer
// has to hear it first, and a window's listeners run in the order they were added.

let open: (() => void) | null = null;

/** Called once, before the router is made: from then on a Back with a picture open is the viewer's alone. */
export function catchBack(): void {
  addEventListener('popstate', (event) => {
    const back = open;
    if (!back) return;
    open = null;
    event.stopImmediatePropagation();
    back();
  });
}

/** Hands the next Back to `back`, until `signal`. */
export function onBack(back: () => void, signal: AbortSignal): void {
  open = back;
  signal.addEventListener('abort', () => {
    if (open === back) open = null;
  });
}
