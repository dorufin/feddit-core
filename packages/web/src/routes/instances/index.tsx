import { Text } from '@feddit-core/ui/components/text';
import { ListSkeleton } from '@feddit-core/ui/skeleton/skeletons';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslate } from '../../i18n/use-translate.ts';
import { headTitle } from '../../shell/title.ts';
import { loadInstances } from './-load.ts';
import { InstancesPage } from './-ui/instances-page.tsx';
import instancesCss from './-ui/instances.css?url';

// /instances: the public list of the servers this one federates with (Commons, branch 5), linked
// from the sidebar's site pages, the folded rail's site menu and the phone's You tab.
export const Route = createFileRoute('/instances/')({
  loader: () => loadInstances(),
  head: (context) => ({ meta: headTitle(context, 'facts', 'instances.title'), links: [{ rel: 'stylesheet', href: instancesCss }] }),
  pendingComponent: InstancesPending,
  component: Instances,
});

/** The page's loading host: its title, then rows for the list. */
function InstancesPending() {
  const { t } = useTranslate();
  return (
    <main className="pb-page instances-page" aria-busy="true">
      <Text as="h1" variant="heading" size="md">
        {t('facts', 'instances.title')}
      </Text>
      <ListSkeleton label={t('shell', 'loading.page')} />
    </main>
  );
}

function Instances() {
  return <InstancesPage instances={Route.useLoaderData().instances} />;
}
