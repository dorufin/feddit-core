import { useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Card } from '../components/card.tsx';
import { useFieldProblem } from '../components/field-problem.tsx';
import { Notice } from '../components/notice.tsx';
import { Prose } from '../components/prose.tsx';
import { Text } from '../components/text.tsx';
import { TextArea } from '../components/mux-text-area.tsx';
import { link, wrap, type Insert } from './insert.ts';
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

type Preview = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; html: string } | { status: 'failed' };

/**
 * A plain textarea with a row of buttons that insert Markdown at the selection, and a Write and
 * Preview pair. The text is never rendered in the browser: Preview asks the server through
 * `renderPreview`, so it shows what will be published. The buttons and the pair need
 * JavaScript, so they stay disabled until the page has hydrated (the compact form leaves them out until then); the
 * textarea works without it. Edits go through `execCommand('insertText')` so that Undo still works after a button.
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
  placeholder,
  required,
  readOnly,
  className,
  compact,
  Tools,
}: MarkdownEditorProps & { compact?: CompactForm; Tools: ComponentType<MarkdownToolsProps> }) {
  const textArea = useRef<HTMLTextAreaElement>(null);
  const selection = useRef<{ start: number; end: number } | null>(null);
  const requested = useRef(0);
  const enhanced = useHydrated();
  const closed = compact?.open === false;
  const { ref: root, problem, settle } = useFieldProblem<HTMLDivElement>();
  // The caller's message wins; otherwise the browser's verdict on a required text.
  const message = closed ? undefined : invalid && errorMessage ? errorMessage : problem;
  const [height, setHeight] = useState(0);
  const [view, setView] = useState<'write' | 'preview'>('write');
  const [preview, setPreview] = useState<Preview>({ status: 'idle' });

  // A re-render after an edit must not move the caret off the edit's own selection.
  useLayoutEffect(() => {
    const area = textArea.current;
    if (area && selection.current) area.setSelectionRange(selection.current.start, selection.current.end);
    selection.current = null;
  }, [value]);

  function apply(insert: Insert) {
    const area = textArea.current;
    if (!area) return;
    const next = insert(area.value, area.selectionStart, area.selectionEnd);
    if (next.value !== area.value) {
      selection.current = { start: next.selectionStart, end: next.selectionEnd };
      // Without scrolling: a stuck comment box brought into view would carry the page away from the comment being answered.
      area.focus({ preventScroll: true });
      area.select();
      // The browser's own edit keeps the undo history; where it refuses, the controlled value does the job.
      if (!document.execCommand('insertText', false, next.value)) onChange(next.value);
    }
    area.setSelectionRange(next.selectionStart, next.selectionEnd);
    area.focus({ preventScroll: true });
  }

  // What is wrong is said under the text, so it is shown; and a closed box opens on its text.
  const wrong = message !== undefined;
  const [wasWrong, setWasWrong] = useState(wrong);
  if (wrong !== wasWrong) setWasWrong(wrong);
  if (view === 'preview' && (closed || compact?.closing || (wrong && !wasWrong))) setView('write');

  const shortcuts: Record<string, Insert | undefined> = {
    b: wrap('**'),
    i: wrap('*'),
    k: link({ text: labels.linkText, url: labels.linkUrl }),
  };

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (event.key === 'Enter' && onSubmitShortcut) {
      event.preventDefault();
      onSubmitShortcut();
      return;
    }
    const insert = shortcuts[event.key.toLowerCase()];
    if (!insert) return;
    event.preventDefault();
    apply(insert);
  }

  async function show(next: 'write' | 'preview') {
    if (next === 'preview') {
      compact?.settle?.();
      setHeight(textArea.current?.offsetHeight ?? 0);
    }
    setView(next);
    if (next === 'write') return;
    const mine = ++requested.current;
    if (value.trim() === '') return setPreview({ status: 'idle' });
    setPreview({ status: 'loading' });
    try {
      const html = await renderPreview(value);
      if (mine === requested.current) setPreview({ status: 'ready', html });
    } catch {
      if (mine === requested.current) setPreview({ status: 'failed' });
    }
  }

  const tools = (
    <Tools
      labels={labels}
      insertSpoiler={insertSpoiler}
      view={view}
      onView={(next) => void show(next)}
      apply={apply}
      disabled={!enhanced || disabled === true}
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
          <TextArea.TextArea ref={textArea} name={name} rows={rows} placeholder={placeholder} onKeyDown={onKeyDown} />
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
          {preview.status === 'loading' && (
            <Text as="p" size={previewSize} color="muted">
              {labels.previewLoading}
            </Text>
          )}
          {preview.status === 'idle' && (
            <Text as="p" size={previewSize} color="muted">
              {labels.previewEmpty}
            </Text>
          )}
          {preview.status === 'failed' && (
            <Notice tone="danger" role="alert">
              {labels.previewFailed}
            </Notice>
          )}
          {preview.status === 'ready' && (
            <>
              {previewLead}
              <Prose html={preview.html} size={previewSize} />
            </>
          )}
        </Card.Root>
      )}
      {compact && (
        <div className="pb-md__foot">
          {enhanced && !closed && tools}
          <div className="pb-md__actions">{compact.actions}</div>
        </div>
      )}
    </div>
  );
}
