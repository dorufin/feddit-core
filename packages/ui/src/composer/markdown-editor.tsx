import { MarkdownField, type MarkdownEditorProps } from './markdown-field.tsx';
import { MarkdownTools } from './markdown-tools.tsx';

export type { MarkdownEditorLabels, MarkdownEditorProps } from './markdown-field.tsx';

/** The Markdown editor of a page made for writing (a post, a bio, a community): its tools over a tall text (MarkdownField). */
export function MarkdownEditor(props: MarkdownEditorProps) {
  return <MarkdownField {...props} Tools={MarkdownTools} />;
}
