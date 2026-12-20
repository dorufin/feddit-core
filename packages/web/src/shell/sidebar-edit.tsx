import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { SquarePenIcon } from '@feddit-core/ui/components/icons';
import { Sidebar } from '@feddit-core/ui/components/sidebar';
import { Text } from '@feddit-core/ui/components/text';
import { lazy, Suspense } from 'react';
import { useTranslate } from '../i18n/use-translate.ts';
import { editSidebarId, setSidebarEditing } from './sidebar-editor/inline-state.ts';
import { adminPaths } from './paths.ts';

// Edit sidebar for admins (mocks B and C): at the open sidebar's foot it draws the editor in the sidebar's place
// (sidebar-editor/inline.tsx, loaded only then, with its icons and stylesheet); folded into the rail, where there is no
// room for the list, its pencil opens the settings page, as the phone drawer's Edit sidebar does (shell.tsx).

const InlineEditor = lazy(() => import('./sidebar-editor/inline.tsx'));

/** The sidebar's own editor, loaded on first use. */
export function SidebarInlineEditor({ siteName }: { siteName: string }) {
  const { t } = useTranslate();
  return (
    <Suspense
      fallback={
        <Text size="sm" color="muted" className="pb-side__edit-loading" aria-busy="true">
          {t('sidebar', 'inline.loading')}
        </Text>
      }
    >
      <InlineEditor siteName={siteName} />
    </Suspense>
  );
}

/** Edit sidebar at the sidebar's foot: a button that opens the editor in place, or in the rail a link to the page. */
export function EditSidebarFoot({ folded }: { folded: boolean }) {
  const { t } = useTranslate();
  const label = t('sidebar', 'edit');
  return (
    <Sidebar.Footer className="pb-side__edit">
      {folded ? (
        <ButtonLink href={adminPaths.sidebar} variant="ghost" size="sm" aria-label={label} title={label}>
          <SquarePenIcon />
        </ButtonLink>
      ) : (
        <Button id={editSidebarId} variant="ghost" size="sm" onActivate={() => setSidebarEditing(true)}>
          <SquarePenIcon />
          {label}
        </Button>
      )}
    </Sidebar.Footer>
  );
}
