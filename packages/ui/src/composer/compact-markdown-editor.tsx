import { lazy, Suspense, type ComponentType } from 'react';
import { MarkdownField, type CompactForm, type MarkdownEditorProps } from './markdown-field.tsx';
import type { MarkdownToolsProps } from './markdown-tools.tsx';

/** What a page gives the Markdown editor beside its text: the words, the spoiler's edit and the server's rendering. */
export type MarkdownHelp = Pick<MarkdownEditorProps, 'labels' | 'insertSpoiler' | 'renderPreview'>;

const load = () => import('./markdown-tools.tsx');
// Without them (the connection is gone) the box is still a text to write and send.
const Tools = lazy<ComponentType<MarkdownToolsProps>>(() =>
  load().then(
    ({ MarkdownTools }) => ({ default: MarkdownTools }),
    () => ({ default: () => null }),
  ),
);

function LoadedTools(props: MarkdownToolsProps) {
  return (
    <Suspense fallback={<span className="pb-md__waiting" />}>
      <Tools {...props} />
    </Suspense>
  );
}

/** The Markdown editor in a comment box (MarkdownField's compact form); its tools' script loads once a box is open. */
export function CompactMarkdownEditor({
  actions,
  open = true,
  ...props
}: MarkdownEditorProps & { actions: CompactForm['actions']; open?: boolean }) {
  return <MarkdownField rows={3} {...props} compact={{ actions, open }} Tools={LoadedTools} />;
}
