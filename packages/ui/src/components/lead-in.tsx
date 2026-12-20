import type { ReactNode } from 'react';
import { Text } from './text.tsx';

/**
 * A sentence that leads to another page: its lead-in as plain muted text, then its one `Button` or
 * `ButtonLink`, on one line while they fit ("No account?" then Sign up with an invite). A link never
 * ends such a sentence beside buttons.
 */
export function LeadIn({ text, children }: { text: ReactNode; children: ReactNode }) {
  return (
    <div className="pb-lead-in">
      <Text as="p" size="sm" color="muted">
        {text}
      </Text>
      {children}
    </div>
  );
}
