import { sidebarFor, type SidebarLayout, type SidebarViewer } from '@feddit-core/schema/sidebar';
import { sidebarIcons } from '@feddit-core/ui/components/icons-sidebar';
import { Sidebar } from '@feddit-core/ui/components/sidebar';
import { ToggleButton, ToggleButtonGroup } from '@feddit-core/ui/components/toggle-button-group';
import { useState } from 'react';
import { useTranslate } from '../../i18n/use-translate.ts';
import { SidebarNav, type SidebarContent } from '../sidebar.tsx';

/** The kinds of reader the preview shows the sidebar to. */
export type PreviewViewer = 'out' | 'in' | 'staff';

const viewers: Record<PreviewViewer, SidebarViewer> = {
  out: { signedIn: false, staff: false, moderates: false },
  in: { signedIn: true, staff: false, moderates: false },
  // A moderator who is also an admin: everything staff can see.
  staff: { signedIn: true, staff: true, moderates: true },
};

/**
 * The real sidebar (SidebarNav, as the shell draws it) from the draft, as a signed-out visitor, a signed-in reader or
 * staff sees it, each with its own communities (`contents`). Inert: it shows, it does not navigate or fold.
 */
export function SidebarPreview({ layout, contents }: { layout: SidebarLayout; contents: Record<PreviewViewer, SidebarContent> }) {
  const { t } = useTranslate();
  const [viewer, setViewer] = useState<PreviewViewer>('in');
  const label = t('sidebar', 'preview.sidebar');
  return (
    <section className="se-split__preview" aria-label={t('sidebar', 'preview')}>
      <ToggleButtonGroup
        aria-label={t('sidebar', 'preview.label')}
        size="sm"
        selectionMode="single"
        disallowEmptySelection
        selectedIds={[viewer]}
        onSelectionChange={([id]) => {
          if (id === 'out' || id === 'in' || id === 'staff') setViewer(id);
        }}
      >
        <ToggleButton id="out">{t('sidebar', 'preview.out')}</ToggleButton>
        <ToggleButton id="in">{t('sidebar', 'preview.in')}</ToggleButton>
        <ToggleButton id="staff">{t('sidebar', 'preview.staff')}</ToggleButton>
      </ToggleButtonGroup>
      <div className="se-preview" inert data-testid="sidebar-preview" data-viewer={viewer}>
        {/* As the shell's sidebar: every name on the community pictures' line. */}
        <Sidebar.Provider pictures>
          <Sidebar.Root className="pb-side se-preview__side" aria-label={label}>
            <SidebarNav
              sidebar={sidebarFor(layout, viewers[viewer])}
              content={contents[viewer]}
              pathname=""
              navLabel={label}
              glyphOf={(name) => sidebarIcons[name]}
            />
          </Sidebar.Root>
        </Sidebar.Provider>
      </div>
    </section>
  );
}
