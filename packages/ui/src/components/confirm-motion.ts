import { useEffect, useState } from 'react';

/** How long a press's mark stays: the length of pb-confirm-on in confirm-motion.css, so the move ends first. */
export const CONFIRM_MS = 1300;

/**
 * The confirmation a toggle plays once the server's answer shows (confirm-motion.css): Join, Save and the star, as
 * the follow bell does. Call with whether the toggle is on and whether a press is on its way; spread the
 * result onto the button. A press (busy rising) asks for the other state; once nothing is pending and the
 * toggle shows that state, `data-confirm` names it and the icon moves once. The mark only ever comes from a
 * press in this mount, so nothing moves as the page loads or its data reloads. The new state may land a
 * render after busy ends (a router reload), so the mark waits for it; a refusal, which never shows it, is
 * forgotten after the same while.
 */
export function useConfirmMotion(on: boolean, busy: boolean) {
  const [asked, setAsked] = useState<boolean>();
  const [wasBusy, setWasBusy] = useState(busy);
  if (busy !== wasBusy) {
    setWasBusy(busy);
    if (busy) setAsked(!on);
  }
  // Restarted when the state lands, so the mark outlasts the move it starts.
  useEffect(() => {
    if (busy || asked === undefined) return;
    const timer = setTimeout(() => setAsked(undefined), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [busy, asked, on]);
  const confirm: 'on' | 'off' | undefined = !busy && asked === on ? (on ? 'on' : 'off') : undefined;
  return { 'data-confirm': confirm };
}
