import type { MouseEvent } from 'react';

/**
 * A press on the own space of a row that opens something (a feed row's post, an inbox row's comment): not on a control,
 * the vote (its number too), a form or a link, and not the end of a text selection. Mux UI's disabled buttons let a
 * press through to what is under them, so a press inside one's box counts as on it.
 */
export function rowPress(event: MouseEvent<HTMLElement>): boolean {
  if (event.defaultPrevented || window.getSelection()?.toString()) return false;
  if (
    (event.target as Element).closest('a, button, input, textarea, select, form, .pb-vote, [role="button"], [role="menu"], [role="dialog"]')
  )
    return false;
  return ![...event.currentTarget.querySelectorAll(':disabled')].some((control) => {
    const { left, right, top, bottom } = control.getBoundingClientRect();
    return event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom;
  });
}
