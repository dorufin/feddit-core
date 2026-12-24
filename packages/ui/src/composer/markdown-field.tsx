import { useState, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Card } from '../components/card.tsx';
import { useFieldProblem } from '../components/field-problem.tsx';
import { TextArea } from '../components/mux-text-area.tsx';
import type { Insert } from './insert.ts';
import { PreviewText, useMarkdownText } from './markdown-text.tsx';
import type { MarkdownToolsProps } from './markdown-tools.tsx';
import { useHydrated } from './use-hydrated.ts';

export interface MarkdownEditorLabels {
  /** Names the row of formatting buttons. */
  toolbar: string;
  bold: string;
  italic: string;
  strikethrough: string;
  link: string;
  quote: string;
  code: string;
  bulletList: string;
  numberedList: string;
  heading: string;
  spoiler: string;
  /** What a new link shows before it is filled in: the link's text and its address. */
  linkText: string;
  linkUrl: string;
  /** Names the Write and Preview pair. */
  view: string;
  write: string;
  preview: string;
  previewLoading: string;
  previewEmpty: string;
  previewFailed: string;
}

export interface MarkdownEditorProps {
  /** The field's name in the form. */
  name: string;
  /** The textarea's name for assistive technology; the page shows its own visible label. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  labels: MarkdownEditorLabels;
  /** The spoiler button's edit: core's `insertSpoiler` with the localised title bound (ui imports no core). */
  insertSpoiler: Insert;
  /** The server's rendering of the text, the same renderer the published page uses. */
  renderPreview: (source: string) => Promise<string>;
  /** Shown above the rendered text in Preview, such as the post's title. */
  previewLead?: ReactNode;
  /** Prose's size, as the published text has it: `sm` for a post, a comment or a community's description. */
  previewSize?: 'sm' | 'md';
  rows?: number;
  description?: ReactNode;
  invalid?: boolean;
  errorMessage?: ReactNode;
  disabled?: boolean;
  /** Ctrl or Command with Enter in the text. */
  onSubmitShortcut?: () => void;
  /**
   * The caller's own controls under the text: `apply` makes an edit as the tools do, in Write. Like the tools they are
   * drawn at once and `disabled` until the page has hydrated; without scripts they are not shown (composer.css).
   */
  below?: (apply: (insert: Insert) => void, disabled: boolean) => ReactNode;
  placeholder?: string;
  required?: boolean;
  readOnly?: boolean;
  className?: string;
}

/** The comment box's form of the editor: the text on top, and under it one row of the tools, Write and Preview and the box's own buttons. */
export interface CompactForm {
  /** The box's own buttons, at the row's end: they are there without JavaScript too. */
  actions: ReactNode;
  /** False while the box is closed to a line: no tools, and nothing said of its text. */
  open: boolean;
  /** On its way closed: its row is still there, over the text rather than its preview. */
  closing?: boolean;
  /** Ends a motion of the box, so the text has its own height. */
  settle?: () => void;
}

/**
 * A plain textarea with a row of buttons that insert Markdown at the selection, and a Write and
 * Preview pair. The text is never rendered in the browser: Preview asks the server through
 * `renderPreview`, so it shows what will be published. The buttons and the pair need
 * JavaScript, so they stay disabled until the page has hydrated (the compact form leaves them out until then); the
 * textarea works without it. The edits, the shortcuts and the preview are markdown-text.tsx's.
 * `Tools` draws the buttons: MarkdownEditor has them at once, CompactMarkdownEditor loads them as it opens.
 */
export function MarkdownField({
  name,
  label,
  value,
  onChange,
  labels,
  insertSpoiler,
  renderPreview,
  previewLead,
  previewSize = 'sm',
  rows = 9,
  description,
  invalid,
  errorMessage,
  disabled,
  onSubmitShortcut,
  below,
  placeholder,
  required,
  readOnly,
  className,
  compact,
  Tools,
}: MarkdownEditorProps & { compact?: CompactForm; Tools: ComponentType<MarkdownToolsProps> }) {
  const text = useMarkdownText({ value, onChange, labels, renderPreview, onSubmitShortcut });
  const { textArea, view, setView, preview } = text;
  const enhanced = useHydrated();
  const closed = compact?.open === false;
  const { ref: root, problem, settle } = useFieldProblem<HTMLDivElement>();
  // The caller's message wins; otherwise the browser's verdict on a required text.
  const message = closed ? undefined : invalid && errorMessage ? errorMessage : problem;
  const [height, setHeight] = useState(0);

  // What is wrong is said under the text, so it is shown; and a closed box opens on its text.
  const wrong = message !== undefined;
  const [wasWrong, setWasWrong] = useState(wrong);
  if (wrong !== wasWrong) setWasWrong(wrong);
  if (view === 'preview' && (closed || compact?.closing || (wrong && !wasWrong))) setView('write');

  function show(next: 'write' | 'preview') {
    if (next === 'preview') {
      compact?.settle?.();
      setHeight(textArea.current?.offsetHeight ?? 0);
    }
    void text.show(next);
  }

  function applyInWrite(insert: Insert) {
    // The hidden text takes neither the focus nor the browser's edit, so it is shown first.
    if (view === 'preview') flushSync(() => setView('write'));
    text.apply(insert);
  }

  const off = !enhanced || disabled === true;
  const under = below?.(applyInWrite, off);
  const tools = (
    <Tools
      labels={labels}
      insertSpoiler={insertSpoiler}
      view={view}
      onView={show}
      apply={text.apply}
      disabled={off}
      readOnly={readOnly === true}
      compact={compact !== undefined}
    />
  );
  return (
    <div className={['pb-md', compact && 'pb-md--compact', className].filter(Boolean).join(' ')}>
      {!compact && <div className="pb-md__head">{tools}</div>}
      {/* The write pane stays mounted while previewing, so the form still carries the text. */}
      <div className="pb-md__write" hidden={view === 'preview'}>
        {/* Mux UI's TextArea parts rather than the shared TextAreaField, for the buttons' hold on the textarea.
            The error is an alert: once hydrated nothing else tells a person what is wrong. */}
        <TextArea.Root
          ref={root}
          value={value}
          onChange={(next: string) => {
            onChange(next);
            settle();
          }}
          required={required}
          invalid={message !== undefined || (invalid && !closed)}
          disabled={disabled}
          readOnly={readOnly}
        >
          <TextArea.Label className="pb-sr">{label}</TextArea.Label>
          <TextArea.TextArea ref={textArea} name={name} rows={rows} placeholder={placeholder} onKeyDown={text.onKeyDown} />
          {description && <TextArea.Description>{description}</TextArea.Description>}
          {message && <TextArea.Error role="alert">{message}</TextArea.Error>}
        </TextArea.Root>
      </div>
      {view === 'preview' && (
        <Card.Root
          variant="outlined"
          padding="sm"
          className="pb-md__preview"
          aria-live="polite"
          aria-busy={preview.status === 'loading'}
          // The compact form keeps the text's height and scrolls inside, which the keyboard needs to reach.
          {...(compact && {
            role: 'region',
            'aria-label': labels.preview,
            tabIndex: 0,
            style: { '--pb-md-height': `${height}px` } as CSSProperties,
          })}
        >
          <PreviewText preview={preview} labels={labels} size={previewSize} lead={previewLead} />
        </Card.Root>
      )}
      {under && <div className="pb-md__below">{under}</div>}
      {compact && (
        <div className="pb-md__foot">
          {enhanced && !closed && tools}
          <div className="pb-md__actions">{compact.actions}</div>
        </div>
      )}
    </div>
  );
}
