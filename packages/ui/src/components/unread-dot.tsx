import type { ReactNode } from 'react';

/** The dot that marks something unread. Drawn only: what it marks also says so in words, seen or visually hidden. */
export function UnreadDot() {
  return <span className="pb-unread-dot" aria-hidden="true" />;
}

/** An icon that carries the dot at its top end while `unread`; the same size either way. */
export function UnreadIcon({ unread, children }: { unread: boolean; children: ReactNode }) {
  return (
    <span className="pb-unread-icon" data-unread={unread ? '' : undefined}>
      {children}
      {unread && <UnreadDot />}
    </span>
  );
}
