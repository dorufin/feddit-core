import { sidebarFor, type SidebarLayout, type SidebarViewer } from '@feddit-core/schema/sidebar';
import { sidebarIcons } from '@feddit-core/ui/components/icons-sidebar';
import { Sidebar } from '@feddit-core/ui/components/sidebar';
import { Tabs } from '@feddit-core/ui/components/tabs';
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
  const label = t('sidebar', 'preview.sidebar');
  const as = (viewer: PreviewViewer) => ({
    id: viewer,
    label: t('sidebar', `preview.${viewer}`),
    panel: (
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
    ),
  });
  return (
    <section className="se-split__preview" aria-label={t('sidebar', 'preview')}>
      <Tabs
        aria-label={t('sidebar', 'preview.label')}
        variant="segment"
        size="sm"
        defaultValue="in"
        items={[as('out'), as('in'), as('staff')]}
      />
    </section>
  );
}
