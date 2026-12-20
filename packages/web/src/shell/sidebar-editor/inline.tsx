import { mergeSidebarLayout, type SidebarLayout } from '@feddit-core/schema/sidebar';
import { Badge } from '@feddit-core/ui/components/badge';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { useEffect, useMemo, useRef, useState } from 'react';
import { translatePlural } from '../../i18n/translate.ts';
import { useTranslate } from '../../i18n/use-translate.ts';
import { adminPaths } from '../paths.ts';
import { SidebarEditorList, toSave, useSidebarStore } from './editor.tsx';
import editorCss from './editor.css?url';
import { editSidebarId, setSidebarEditing } from './inline-state.ts';
import { loadSidebarLayout } from './save.ts';
import { useSidebarDraft } from './store.ts';

// The sidebar's own editor (mocks B and C, round B): Edit sidebar at the sidebar's foot draws the settings page's list
// in the sidebar's place, in its narrow form, on the same draft (store.ts), so a change made here shows on the
// settings page as unsaved and either Save stores it. Its foot: Open in settings, what is unsaved, Cancel (drops the
// draft) and Save (stores it for everyone). Loaded only when an admin presses Edit sidebar, with the editor's
// stylesheet and the icons, so no page carries either before.

/** Closes the editor and gives focus back to Edit sidebar. */
function close() {
  setSidebarEditing(false);
  requestAnimationFrame(() => document.getElementById(editSidebarId)?.focus());
}

export default function InlineSidebarEditor({ siteName }: { siteName: string }) {
  const { t } = useTranslate();
  const [loaded, setLoaded] = useState<{ layout: SidebarLayout | null } | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    loadSidebarLayout().then(
      (answer) => live && setLoaded(answer.ok ? { layout: answer.layout } : 'failed'),
      () => live && setLoaded('failed'),
    );
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="se-inline" data-testid="sidebar-inline-editor">
      {/* React puts the sheet in the head and draws the editor once it has loaded. */}
      <link rel="stylesheet" href={editorCss} precedence="default" />
      <div className="se-inline__head">
        <Text variant="label" size="sm">
          {t('sidebar', 'inline.title')}
        </Text>
        <Badge tone="brand">{t('sidebar', 'inline.admins')}</Badge>
      </div>
      {loaded === null ? (
        <div className="se-inline__body" aria-busy="true">
          <Text size="sm" color="muted">
            {t('sidebar', 'inline.loading')}
          </Text>
        </div>
      ) : loaded === 'failed' ? (
        <div className="se-inline__body">
          <Notice role="alert" tone="danger">
            {t('sidebar', 'inline.loadFailed')}
          </Notice>
          <Button variant="neutral" size="sm" onActivate={close}>
            {t('sidebar', 'dialog.cancel')}
          </Button>
        </div>
      ) : (
        <InlineBody saved={loaded.layout} siteName={siteName} />
      )}
    </div>
  );
}

function InlineBody({ saved, siteName }: { saved: SidebarLayout | null; siteName: string }) {
  const { t, locale } = useTranslate();
  const merged = useMemo(() => mergeSidebarLayout(saved), [saved]);
  const draft = useSidebarDraft(merged);
  const { busy, store } = useSidebarStore(draft);
  const [failed, setFailed] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  // Opened, focus goes to the first row's Options, where the keyboard starts.
  useEffect(() => {
    body.current?.querySelector<HTMLElement>('.se-row button')?.focus();
  }, []);
  const save = async () => {
    setFailed(false);
    if (await store(toSave(draft.layout), 'save')) close();
    else setFailed(true);
  };
  return (
    <>
      <div className="se-inline__body" ref={body}>
        <SidebarEditorList
          layout={draft.layout}
          change={(edit) => {
            setFailed(false);
            draft.change(edit);
          }}
          siteName={siteName}
          narrow
        />
      </div>
      <div className="se-inline__foot">
        {failed && (
          <Notice role="alert" tone="danger">
            {t('sidebar', 'failed')}
          </Notice>
        )}
        <ButtonLink href={adminPaths.sidebar} variant="ghost" size="sm" onClick={() => setSidebarEditing(false)}>
          {t('sidebar', 'inline.open')}
        </ButtonLink>
        {draft.changes > 0 && (
          <Text size="sm" color="muted" data-testid="sidebar-inline-unsaved">
            {translatePlural(locale, 'sidebar', 'unsaved', draft.changes)}
          </Text>
        )}
        <span className="se-inline__end">
          <Button
            variant="neutral"
            size="sm"
            disabled={busy !== null}
            onActivate={() => {
              draft.discard();
              close();
            }}
          >
            {t('sidebar', 'dialog.cancel')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={draft.changes === 0 && busy === null}
            pending={busy === 'save'}
            onActivate={() => void save()}
          >
            {t('sidebar', 'save')}
          </Button>
        </span>
      </div>
    </>
  );
}
