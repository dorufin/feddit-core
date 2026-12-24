import { useId, type ReactNode, type TextareaHTMLAttributes, type Ref } from 'react';
import { useKeptValue } from '../components/kept-value.ts';
import { Text } from '../components/text.tsx';

export interface BareTextAreaProps extends Pick<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'name' | 'rows' | 'placeholder' | 'onKeyDown' | 'enterKeyHint'
> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** `title` reads as a large title, `text` as the text under it. */
  look: 'title' | 'text';
  description?: ReactNode;
  /** What is wrong with it: said under it and as an alert, and the text is then invalid. */
  error?: ReactNode;
  className?: string;
  ref?: Ref<HTMLTextAreaElement>;
}

/**
 * A text to write in that is the page's own, not a field on it: no box, and as tall as its text. Mux UI's TextArea has
 * a box and one height, and neither can be asked away. It keeps what was typed before the page hydrated, as Mux's
 * fields here do (kept-value.ts), and is a plain form control without scripts.
 */
export function BareTextArea({ label, value, onChange, look, description, error, className, ref, ...control }: BareTextAreaProps) {
  const id = useId();
  const { ref: root, value: shown, onChange: keep } = useKeptValue<HTMLDivElement>({ value, onChange }, undefined);
  const described = [description && `${id}-said`, error && `${id}-wrong`].filter(Boolean).join(' ');
  return (
    <div ref={root} className={['pb-bare', `pb-bare--${look}`, className].filter(Boolean).join(' ')}>
      {/* The same text again, for the browsers that cannot size a text area by its content (bare-text-area.css). */}
      <div className="pb-bare__fit" data-text={shown}>
        <textarea
          {...control}
          ref={ref}
          className="pb-bare__text"
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
          value={shown}
          onChange={(event) => keep(event.currentTarget.value)}
        />
      </div>
      {description && (
        <Text as="p" size="sm" color="muted" id={`${id}-said`} className="pb-bare__note">
          {description}
        </Text>
      )}
      {error && (
        <Text as="p" size="sm" role="alert" id={`${id}-wrong`} className="pb-bare__note pb-bare__note--wrong">
          {error}
        </Text>
      )}
    </div>
  );
}
