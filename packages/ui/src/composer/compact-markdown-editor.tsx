import { useEffect, useRef, useState, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { fadeIn } from '../motion/arrive.ts';
import { MarkdownField, type CompactForm, type MarkdownEditorProps } from './markdown-field.tsx';
import type { MarkdownToolsProps } from './markdown-tools.tsx';

/** What a page gives the Markdown editor beside its text: the words, the spoiler's edit and the server's rendering. */
export type MarkdownHelp = Pick<MarkdownEditorProps, 'labels' | 'insertSpoiler' | 'renderPreview'>;

let tools: ComponentType<MarkdownToolsProps> | undefined;
let loading: Promise<void> | undefined;

/**
 * Fetches the tools' script, once: a box asks for it ahead of its opening, so that its row is whole from the first
 * frame. A failed one is asked for again the next time.
 */
export function loadTools(): Promise<void> {
  loading ??= import('./markdown-tools.tsx').then(
    ({ MarkdownTools }) => {
      tools = MarkdownTools;
    },
    () => {
      loading = undefined;
    },
  );
  return loading;
}

/** The tools, or their room until their script is there, when they fade in. Without them the box is still a text to write and send. */
function LoadedTools(props: MarkdownToolsProps) {
  const [Tools, setTools] = useState(() => tools);
  const room = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const row = room.current?.parentElement;
    if (!row) return;
    let live = true;
    void loadTools().then(() => {
      if (!live || !tools) return;
      flushSync(() => setTools(() => tools));
      fadeIn([...row.querySelectorAll<HTMLElement>(':scope > :not(.pb-md__actions)')]);
    });
    return () => {
      live = false;
    };
  }, []);
  return Tools ? (
    <Tools {...props} />
  ) : (
    <>
      <span ref={room} className="pb-md__waiting" />
      <span className="pb-md__waiting pb-md__waiting--view" />
    </>
  );
}

/** The Markdown editor in a comment box (MarkdownField's compact form); its tools' script loads once a box is open, if not before. */
export function CompactMarkdownEditor({
  actions,
  open = true,
  closing,
  settle,
  ...props
}: MarkdownEditorProps & Omit<CompactForm, 'open'> & { open?: boolean }) {
  return <MarkdownField rows={3} {...props} compact={{ actions, open, closing, settle }} Tools={LoadedTools} />;
}
