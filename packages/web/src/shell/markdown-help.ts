import { insertSpoiler } from '@feddit-core/core/markdown/toolbar';
import type { MarkdownHelp } from '@feddit-core/ui/composer/compact-markdown-editor';
import { useTranslate } from '../i18n/use-translate.ts';
import { previewBody } from '../routes/submit/-load.ts';
import { useEditorLabels } from '../routes/submit/-ui/labels.ts';

/** What the comment boxes give their Markdown editor. Preview is the server's own rendering, as the comment will be drawn. */
export function useMarkdownHelp(): MarkdownHelp {
  const { t } = useTranslate();
  return {
    labels: useEditorLabels(),
    insertSpoiler: (value, start, end) => insertSpoiler(value, start, end, t('composer', 'editor.spoilerTitle')),
    renderPreview: async (source) => {
      const rendered = await previewBody({ data: { source } });
      if (!rendered) throw new Error('preview refused');
      return rendered.html;
    },
  };
}
