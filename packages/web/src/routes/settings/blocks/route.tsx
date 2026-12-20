import { createFileRoute, Outlet, useMatch } from '@tanstack/react-router';
import { useKeptPage } from '../../../shell/kept-page.ts';
import { SettingsPending } from '../-pending.tsx';
import { BlocksPage } from './-ui/blocks-page.tsx';

// The blocks page (index.tsx) is drawn here, inside the settings frame, from its data, so its tabs stay mounted
// while another tab loads (shell/kept-page.ts): only the open tab's part gives way to its shapes.
export const Route = createFileRoute('/settings/blocks')({
  component: BlocksLayout,
});

function BlocksLayout() {
  const page = useKeptPage(useMatch({ from: '/settings/blocks/', shouldThrow: false }));
  if (page === 'loading') return <SettingsPending />;
  if (!page) return <Outlet />;
  return <BlocksPage data={page.data} search={page.search} loading={page.busy ? <Outlet /> : undefined} />;
}
