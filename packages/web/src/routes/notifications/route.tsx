import { createFileRoute, Outlet, useMatch } from '@tanstack/react-router';
import { useKeptPage } from '../../shell/kept-page.ts';
import { InboxPending } from '../../shell/pending.tsx';
import { Inbox } from './-ui/inbox.tsx';

// The inbox (index.tsx) is drawn here, from its data, so its header and filter tabs stay mounted while another
// filter or page loads (shell/kept-page.ts): only the notices give way to their shapes. The first arrival shows the
// whole inbox's shapes; an error is the child's own.
export const Route = createFileRoute('/notifications')({
  component: InboxLayout,
});

function InboxLayout() {
  const page = useKeptPage(useMatch({ from: '/notifications/', shouldThrow: false }));
  if (page === 'loading') return <InboxPending />;
  if (!page) return <Outlet />;
  return <Inbox data={page.data} search={page.search} loading={page.busy ? <Outlet /> : undefined} />;
}
