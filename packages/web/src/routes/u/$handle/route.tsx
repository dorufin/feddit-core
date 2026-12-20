import { createFileRoute, Outlet, useMatch } from '@tanstack/react-router';
import { useKeptPage } from '../../../shell/kept-page.ts';
import { FeedPending } from '../../../shell/pending.tsx';
import { resolveProfileSearch } from './-search.ts';
import { ProfilePage } from './-ui/profile-page.tsx';

// /u/<handle> and the pages under it. The profile itself (index.tsx) is drawn here, from its data, so the person,
// the tabs and the sort stay mounted while another tab, sort or page of the list loads (shell/kept-page.ts): only
// the list gives way to its rows' shapes. The first arrival shows the whole page's shapes; the edit page, a
// not-found or an error is the child's own.
export const Route = createFileRoute('/u/$handle')({
  component: ProfileLayout,
});

function ProfileLayout() {
  const match = useMatch({ from: '/u/$handle/', shouldThrow: false });
  const page = useKeptPage(match, match?.params.handle);
  if (page === 'loading') return <FeedPending />;
  if (!page) return <Outlet />;
  return <ProfilePage data={page.data} search={resolveProfileSearch(page.search)} loading={page.busy ? <Outlet /> : undefined} />;
}
