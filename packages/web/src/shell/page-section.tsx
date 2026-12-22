import { Text } from '@feddit-core/ui/components/text';
import { useId, type ReactNode } from 'react';

export interface PageSectionProps {
  /** Left out where what the container holds needs no heading of its own. */
  title?: ReactNode;
  /** One line of explanation under the heading. */
  hint?: ReactNode;
  /** Where a link or an answer lands. The heading's own id is then `<id>-title`, for a form it names. */
  id?: string;
  children: ReactNode;
}

/**
 * One section of a page of settings: its heading and an optional line of explanation, then what it holds in a
 * container on the aside's ground and corners (`.pb-panels`). Sections stand in a `.pb-sections`, a page or a form
 * of them; a form inside a section stacks its fields as the section does with `.pb-fields`, and a list whose items are
 * rows takes `.pb-section__rows` (page-section.css).
 */
export function PageSection({ title, hint, id, children }: PageSectionProps) {
  const own = useId();
  const titleId = id ? `${id}-title` : own;
  const body = <div className="pb-section__body pb-fields pb-panels">{children}</div>;
  if (!title) return body;
  return (
    <section className="pb-section" id={id} aria-labelledby={titleId}>
      <div className="pb-section__head">
        <Text as="h2" variant="title" size="sm" id={titleId} className="pb-section__title">
          {title}
        </Text>
        {hint && (
          <Text as="p" color="muted" size="sm">
            {hint}
          </Text>
        )}
      </div>
      {body}
    </section>
  );
}
