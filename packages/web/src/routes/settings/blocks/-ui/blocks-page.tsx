import { Button } from '@feddit-core/ui/components/button';
import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { Handle, neutraliseBidi } from '@feddit-core/ui/components/handle';
import { Table } from '@feddit-core/ui/components/table';
import { Text } from '@feddit-core/ui/components/text';
import { TextField } from '@feddit-core/ui/components/text-field';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { translatePlural } from '../../../../i18n/translate.ts';
import { useDate } from '../../../auth/-ui/page.tsx';
import { Badge } from '@feddit-core/ui/components/badge';
import { LinkTabs } from '@feddit-core/ui/components/link-tabs';
import { Notice } from '@feddit-core/ui/components/notice';
import { leave, useGone } from '@feddit-core/ui/motion/leave.ts';
import type { BlocksData } from '../-load.ts';
import { blockTabs, blocksPath, kindOfTab, type BlocksSearch } from '../-tabs.ts';
import { BlockForm } from './block-form.tsx';
import type { ReactNode } from 'react';
import { useRouteHydrated } from '../../../../shell/hydration.ts';
import { blockError } from './errors.ts';
import { rich } from '../../../modlog/-ui/rich.tsx';

const prefixOf = { person: '@', community: '!', instance: '' } as const;

/**
 * The page after blocks-tabs.html: three tabs as links, an explanation and an add field for the open one, then its
 * list. The tabs follow `search`, the address being shown or loaded; while another tab loads, `data` is the last
 * one's and `loading` stands in for the open tab's part (route.tsx).
 */
export function BlocksPage({ data, search, loading }: { data: BlocksData; search: BlocksSearch; loading?: ReactNode }) {
  const { t, locale } = useTranslate();
  useRouteHydrated();
  const date = useDate();
  const { tab } = data;
  const kind = kindOfTab[tab];
  const failure = blockError(search.error, tab, search.q);
  // An unblocked row fades out and goes at once, the rows below gliding up; the reload then says what is listed.
  // Focus that was in it goes to the next row's Remove, else the previous row's, else the add field.
  const { gone, hide } = useGone<string>(data.rows);
  const rows = data.rows.filter((row) => !gone.has(row.id));
  const leaves = (id: string) => (form: HTMLFormElement) => {
    const row = form.closest<HTMLElement>('tr');
    if (!row) return Promise.resolve();
    const all = [...(row.parentElement?.children ?? [])];
    const at = all.indexOf(row);
    const nearest = [...all.slice(at + 1), ...all.slice(0, at).reverse()];
    return leave(row, () => hide(id), {
      refocus: () =>
        (
          nearest.find((other) => other.isConnected)?.querySelector<HTMLElement>('form button') ??
          document.querySelector<HTMLElement>('.blk-add input')
        )?.focus(),
    });
  };
  return (
    <>
      <LinkTabs
        aria-label={t('blocks', 'tabs.label')}
        variant="segment"
        items={blockTabs.map((name) => ({
          to: `${blocksPath}?tab=${name}`,
          active: name === (search.tab ?? 'people'),
          label: (
            <>
              {t('blocks', `tab.${name}`)}
              <Badge>{data.counts[kindOfTab[name]]}</Badge>
            </>
          ),
        }))}
      />

      {loading ?? (
        <section aria-label={t('blocks', `tab.${tab}`)} className="settings__main">
          <Text as="p">
            <Text variant="label" size="md">
              {t('blocks', `${tab}.lead`)}
            </Text>{' '}
            {t('blocks', `${tab}.body`)}
          </Text>

          {data.just && (
            <Notice
              tone="success"
              role="status"
              action={
                <BlockForm kind={kind} fields={{ intent: 'remove', kind, target: data.just.id }}>
                  <Button type="submit" variant="neutral" size="sm">
                    {t('blocks', 'just.undo')}
                  </Button>
                </BlockForm>
              }
            >
              {t('blocks', 'just', { name: data.just.name })}
            </Notice>
          )}

          {/* An error from a form posted without scripts; the enhanced form shows its own beside the field. */}
          {failure && (
            <Notice tone="danger" role="alert">
              {t('blocks', failure.key, failure.params)}
            </Notice>
          )}

          {/* Keyed by the tab: a refusal shown beside the field belongs to the tab it was typed on. */}
          <BlockForm key={tab} kind={kind} className="blk-add" fields={{ intent: 'add', kind }}>
            <TextField
              label={t('blocks', `${tab}.field`)}
              name="handle"
              required
              autoComplete="off"
              placeholder={t('blocks', `${tab}.placeholder`)}
              defaultValue={search.error ? search.q : undefined}
              className="blk-add__field"
            />
            <Button type="submit" variant="danger">
              {t('blocks', 'add')}
            </Button>
          </BlockForm>

          {rows.length === 0 ? (
            <EmptyState title={t('blocks', `${tab}.emptyTitle`)}>{t('blocks', `${tab}.empty`)}</EmptyState>
          ) : (
            <div className="blk-list">
              <Table
                aria-label={t('blocks', 'list.label', { kind: t('blocks', `tab.${tab}`) })}
                columns={[
                  { id: 'name', label: t('blocks', 'column.name'), isRowHeader: true },
                  { id: 'details', label: t('blocks', 'column.details') },
                  { id: 'actions', label: t('blocks', 'column.actions') },
                ]}
                rows={rows.map((row) => ({
                  id: row.id,
                  textValue: row.handle,
                  values: {
                    name: kind === 'instance' ? neutraliseBidi(row.handle) : <Handle prefix={prefixOf[kind]} handle={row.handle} />,
                    details: (
                      <Text size="sm" color="muted" className="blk-details">
                        {rich(t('blocks', 'row.blocked'), { date: date(row.blockedAt) })}
                        {row.hides &&
                          ` · ${t('blocks', 'row.hides', {
                            people: translatePlural(locale, 'blocks', 'row.people', row.hides.people),
                            communities: translatePlural(locale, 'blocks', 'row.communities', row.hides.communities),
                          })}`}
                      </Text>
                    ),
                    actions: (
                      <BlockForm kind={kind} fields={{ intent: 'remove', kind, target: row.id }} leaves={leaves(row.id)}>
                        <Button
                          type="submit"
                          variant="neutral"
                          size="sm"
                          aria-label={`${t('blocks', 'remove')} ${prefixOf[kind]}${neutraliseBidi(row.handle)}`}
                        >
                          {t('blocks', 'remove')}
                        </Button>
                      </BlockForm>
                    ),
                  },
                }))}
              />
            </div>
          )}
        </section>
      )}
    </>
  );
}
