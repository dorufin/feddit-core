import { createFileRoute, Outlet, useMatch } from '@tanstack/react-router';
import { useKeptPage } from '../../../shell/kept-page.ts';
import { CommunityPage } from '../-ui/community-page.tsx';
import { CommunityPending } from '../-ui/community-pending.tsx';
import { GateNotice } from '../-ui/gate.tsx';

// /c/<handle> and the pages under it. The community page (index.tsx), or its NSFW gate, is drawn here from its data,
// so the header, the tabs and the sort stay mounted while another sort, period or batch loads (shell/kept-page.ts):
// only the posts give way to their shapes. The first arrival shows the whole page's shapes; the edit and moderators
// pages, a not-found or an error are the child's own.
export const Route = createFileRoute('/c/$handle')({
  component: CommunityLayout,
});

function CommunityLayout() {
  const match = useMatch({ from: '/c/$handle/', shouldThrow: false });
  const page = useKeptPage(match, match?.params.handle);
  if (page === 'loading') return <CommunityPending />;
  if (!page) return <Outlet />;
  const { error, tab, ...feed } = page.search;
  if (page.data.kind === 'gate') return <GateNotice data={page.data} error={error} />;
  return <CommunityPage data={page.data} search={feed} tab={tab ?? 'posts'} error={error} loading={page.busy ? <Outlet /> : undefined} />;
}
