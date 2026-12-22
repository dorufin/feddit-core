import type { InstanceRow } from '@feddit-core/schema/views';
import { Link } from '@feddit-core/ui/components/link';
import { Text } from '@feddit-core/ui/components/text';
import { getRouteApi } from '@tanstack/react-router';
import { translatePlural } from '../../../i18n/translate.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { softwareName } from '../-software.ts';
import { PageHeader } from '../../../shell/view-header.tsx';

const root = getRouteApi('__root__');

/** A peer's own site, or null for a domain that is not a plain host as it stands (so the link can only go there). */
const siteOf = (domain: string) => {
  const url = URL.parse(`https://${domain}/`);
  return url?.host === domain ? url.href : null;
};

/**
 * The Instances list (Commons, the mock's InstancesView): how many servers this one federates with,
 * then one row each, its domain and its software ("Software unknown" when its NodeInfo has not
 * said), the domain a link to the peer's own site. Only the two public fields reach it.
 */
export function InstancesList({ instances }: { instances: readonly InstanceRow[] }) {
  const { t, locale } = useTranslate();
  const { shell } = root.useLoaderData();
  const site = shell.siteName;
  return (
    <>
      <Text as="p" color="muted">
        {instances.length === 0
          ? t('facts', 'instances.none', { site })
          : translatePlural(locale, 'facts', 'instances.intro', instances.length, { site })}
      </Text>
      {instances.length > 0 && (
        <ul className="instances-list" aria-label={t('facts', 'instances.list', { site })}>
          {instances.map((instance) => {
            const site = siteOf(instance.domain);
            const domain = <bdi dir="ltr">{instance.domain}</bdi>;
            return (
              <li key={instance.domain} className="instances-row">
                <Text variant="label" className="instances-domain">
                  {site ? (
                    <Link href={site} rel="noopener noreferrer nofollow">
                      {domain}
                    </Link>
                  ) : (
                    domain
                  )}
                </Text>
                <Text size="sm" color="muted">
                  {softwareName(instance.software) ?? t('facts', 'instances.unknown')}
                </Text>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** The public Instances page: its title, then the list. */
export function InstancesPage({ instances }: { instances: readonly InstanceRow[] }) {
  const { t } = useTranslate();
  useRouteHydrated();
  return (
    <main className="pb-page instances-page">
      <PageHeader title={t('facts', 'instances.title')} />
      <InstancesList instances={instances} />
    </main>
  );
}
