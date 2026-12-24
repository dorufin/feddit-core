/**
 * Whether the person is still where they pressed something once its answer is drawn: focus is in one of `places`, or
 * nowhere (what they pressed was redrawn or taken out). Only then may a page move focus, or scroll, for them.
 */
export function stillAt(...places: readonly (Element | null | undefined)[]): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || places.some((place) => place?.contains(active));
}
