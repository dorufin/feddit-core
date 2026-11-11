import { Card } from '@feddit-core/ui/components/card';
import { Disclosure } from '@feddit-core/ui/components/disclosure';
import { Handle } from '@feddit-core/ui/components/handle';
import { Link } from '@feddit-core/ui/components/link';
import { Prose } from '@feddit-core/ui/components/prose';
import { Text } from '@feddit-core/ui/components/text';
import { useTranslate } from '../../../i18n/use-translate.ts';
import type { CommunityPanel } from '../-types.ts';

/** The chosen community's rules and posting warning beside the form (composer-page). */
export function CommunityAside({ panel, loading }: { panel: CommunityPanel | null; loading: boolean }) {
  const { t } = useTranslate();
  return (
    <aside className="cmp__aside" aria-label={t('composer', 'panel.label')} aria-busy={loading}>
      <Card.Root variant="outlined" padding="md">
        {panel === null ? (
          <Card.Body>
            <Text as="p" color="muted">
              {loading ? t('composer', 'panel.loading') : t('composer', 'panel.choose')}
            </Text>
          </Card.Body>
        ) : (
          <>
            <Card.Header>
              <Text as="h2" variant="title" size="sm">
                <Handle prefix="!" handle={panel.handle} />
              </Text>
            </Card.Header>
            <Card.Body className="cmp__aside-body">
              {panel.summary && <Text as="p">{panel.summary}</Text>}
              {panel.sensitive && (
                <Text as="p" color="muted">
                  {t('composer', 'panel.sensitive')}
                </Text>
              )}
              {panel.restricted && (
                <Text as="p" color="muted">
                  {t('composer', 'panel.restricted')}
                </Text>
              )}
              {panel.warning && (
                <>
                  <Text as="h3" variant="label" size="md">
                    {t('composer', 'panel.warning')}
                  </Text>
                  <Text as="p">{panel.warning}</Text>
                </>
              )}
              <Text as="h3" variant="label" size="md">
                {t('composer', 'panel.rules')}
              </Text>
              {panel.rules.length === 0 ? (
                <Text as="p" color="muted">
                  {t('composer', 'panel.noRules')}
                </Text>
              ) : (
                <ol className="cmp__rules">
                  {panel.rules.map(({ title, html }, index) => (
                    <li key={`${index}-${title}`}>
                      {html ? (
                        <Disclosure title={title}>
                          <Prose html={html} />
                        </Disclosure>
                      ) : (
                        <Text>{title}</Text>
                      )}
                    </li>
                  ))}
                </ol>
              )}
              <Link href={panel.href}>{t('composer', 'panel.more')}</Link>
            </Card.Body>
          </>
        )}
      </Card.Root>
    </aside>
  );
}
