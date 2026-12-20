import { createFileRoute, Outlet, useMatch } from '@tanstack/react-router';
import { useKeptPage } from '../../shell/kept-page.ts';
import { DirectoryPage } from './-ui/directory-page.tsx';
import { DirectoryPending } from './-ui/directory-pending.tsx';

// /communities and the posts under it. The directory (index.tsx) is drawn here, from its data, so its header,
// tabs and search stay mounted while another scope, sort, search or page loads (shell/kept-page.ts): only the
// list gives way to its shapes. The first arrival shows the whole directory's shapes.
export const Route = createFileRoute('/communities')({
  component: DirectoryLayout,
});

function DirectoryLayout() {
  const page = useKeptPage(useMatch({ from: '/communities/', shouldThrow: false }));
  if (page === 'loading') return <DirectoryPending />;
  if (!page) return <Outlet />;
  return (
    <DirectoryPage
      data={page.data}
      error={page.search.error}
      pending={page.busy ? page.search : undefined}
      loading={page.busy ? <Outlet /> : undefined}
    />
  );
}
