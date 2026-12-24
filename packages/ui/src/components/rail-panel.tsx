import { useId, type ReactNode } from 'react';
import { Text } from './text.tsx';

export interface RailPanelProps {
  /** The section's heading, which names it. Without one it is a plain block. */
  title?: ReactNode;
  /** For a section whose heading is its own (a community's name beside its picture): the heading's id, in place of a title. */
  labelledBy?: string;
  /** The heading's level: 2 (the default) beside a page's h1. */
  headingLevel?: 2 | 3;
  /** `xs` sets the heading a step smaller, over content of that size. */
  titleSize?: 'sm' | 'xs';
  /** Beside the title: a count, or one link or button ("See all"). */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * One section of the right rail, with an optional heading and action, its content spaced by Mux's group
 * gap. The ground is the rail's (`.pb-panels`, which anything holding sections in a page's flow takes too),
 * and a line stands between two sections. Titled, it is a `section` named by its heading.
 */
export function RailPanel({ title, labelledBy, headingLevel = 2, titleSize = 'sm', action, children, className }: RailPanelProps) {
  const titleId = useId();
  return (
    <section className={['pb-panel', className].filter(Boolean).join(' ')} aria-labelledby={title ? titleId : labelledBy}>
      {(title || action) && (
        <div className="pb-panel__head">
          {title && (
            <Text as={`h${headingLevel}`} id={titleId} variant="label" size={titleSize} className="pb-panel__title">
              {title}
            </Text>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
