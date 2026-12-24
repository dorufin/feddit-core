import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Notice } from '../components/notice.tsx';
import { Prose } from '../components/prose.tsx';
import { Text } from '../components/text.tsx';
import { link, wrap, type Insert } from './insert.ts';
import type { MarkdownEditorLabels, MarkdownEditorProps } from './markdown-field.tsx';

// What every Markdown text shares, whatever it looks like (the editor's boxed field, Create post's bare text): the
// tools' edits, the shortcuts, and the server's preview.

export type Preview = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; html: string } | { status: 'failed' };

/**
 * A textarea's Markdown edits and its preview. Edits go through `execCommand('insertText')` so that Undo still works
 * after a button. The text is never rendered in the browser: `renderPreview` asks the server.
 */
export function useMarkdownText({
  value,
  onChange,
  labels,
  renderPreview,
  onSubmitShortcut,
}: Pick<MarkdownEditorProps, 'value' | 'onChange' | 'labels' | 'renderPreview' | 'onSubmitShortcut'>) {
  const textArea = useRef<HTMLTextAreaElement>(null);
  const selection = useRef<{ start: number; end: number } | null>(null);
  const requested = useRef(0);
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

  return { textArea, apply, onKeyDown, view, setView, show, preview };
}

/** What a preview says: the rendered text under `lead`, or that it is on its way, empty or failed. */
export function PreviewText({
  preview,
  labels,
  size,
  lead,
}: {
  preview: Preview;
  labels: MarkdownEditorLabels;
  size: 'sm' | 'md';
  lead?: ReactNode;
}) {
  if (preview.status === 'failed')
    return (
      <Notice tone="danger" role="alert">
        {labels.previewFailed}
      </Notice>
    );
  if (preview.status === 'ready')
    return (
      <>
        {lead}
        <Prose html={preview.html} size={size} />
      </>
    );
  return (
    <Text as="p" size={size} color="muted">
      {preview.status === 'loading' ? labels.previewLoading : labels.previewEmpty}
    </Text>
  );
}
