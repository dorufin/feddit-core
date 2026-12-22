import { Badge } from '@feddit-core/ui/components/badge';
import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { LinkTabs } from '@feddit-core/ui/components/link-tabs';
import { Notice } from '@feddit-core/ui/components/notice';
import { Pager } from '@feddit-core/ui/components/pager';
import { SearchField } from '@feddit-core/ui/components/search-field';
import { useToast } from '@feddit-core/ui/components/toast';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useRouter } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { PageSection } from '../../../../shell/page-section.tsx';
import { adminPaths } from '../../../../shell/paths.ts';
import { focusSoon } from '../../../c/-ui/removal-post.ts';
import { RemoveDialog, removeFormId, RemoveInPlace } from '../../../c/-ui/remove.tsx';
import { AdminRows } from '../../-rows.tsx';
import { loadAdding, loadRow } from '../-load.ts';
import type { Tab } from '../-read.ts';
import { hrefOf, pathOf, shows as filters, viewOf, type CommunityRow, type Search } from '../-shared.ts';
import { AddDialog, AddingNotice, AddInPlace, useAdding } from './add.tsx';
import { refusal, refusedField } from './errors.ts';
import { PressLink, Row, rowButton, titleOf } from './row.tsx';
import { HomeShows } from './shows.tsx';

/** A row as the removal's confirm step names it. */
const subject = (row: CommunityRow) => ({ title: titleOf(row), address: row.handle, membersHere: row.members, remote: !row.local });

/**
 * The Communities tab: what Home shows, then every community this site knows, to put on Home, take off, remove or
 * restore, and adding more by address. A row keeps its place after a press, so the way back is under the same
 * finger; another filter, search or page draws the list afresh.
 */
export function CommunitiesPage({
  data,
  search,
}: {
  data: Tab & { typed: { addresses: string; account: string } | null };
  search: Search;
}) {
  const { t, locale } = useTranslate();
  const router = useRouter();
  const toast = useToast();
  const hydrated = useHydrated();
  const { homeShows, account, host, counts, totals } = data;
  const view = viewOf(search);
  const here = hrefOf(view);
  const number = new Intl.NumberFormat(locale);

  // Each time a view is opened: what was changed there is kept for that visit alone.
  const [visit, setVisit] = useState({ at: here });
  if (visit.at !== here) setVisit({ at: here });
  // The page as it was drawn, each row as its last change left it. Where the next page starts is kept with the rows:
  // on a filter a change moves others up behind it, and a later start would pass over them.
  const [changed, setChanged] = useState<Pick<Tab, 'rows' | 'next'> & { visit: object }>();
  const { rows, next } = changed?.visit === visit ? changed : data;
  /** Never fails: a row that cannot be read again is drawn afresh with the rest of the page. */
  const readAgain = async (id: string) => {
    const row = await loadRow({ data: { id } }).catch(() => undefined);
    if (row === undefined) setChanged(undefined);
    else
      setChanged((now) => {
        const drawn = now?.visit === visit ? now : { visit, rows: data.rows, next: data.next };
        return { ...drawn, rows: drawn.rows.map((old) => (old.id === id ? (row ?? old) : old)) };
      });
    // The counts, and what the other pages show.
    await router.invalidate().catch(() => undefined);
  };

  const [adding, setAdding] = useState(search.add !== undefined);
  // The address the form starts with, kept while the dialog closes.
  const [first, setFirst] = useState(search.add && search.add !== '1' ? search.add : '');
  // What the dialog holds: the form, or how the list on its way goes. One list running, any admin's, leaves the form free.
  const [listed, setListed] = useState(false);
  const openAdd = (address = '') => {
    setFirst(address);
    setListed(false);
    setAdding(true);
  };
  const { add, setAdd, dismiss } = useAdding(data.add, () => {
    setChanged(undefined);
    void router.invalidate();
  });
  const go = (href: string) => router.navigate({ href, replace: true, resetScroll: false });
  const [removing, setRemoving] = useState(rows.find(({ id, removal }) => id === search.remove && !removal));
  // What was asked about, kept while the dialog closes.
  const [asked, setAsked] = useState(removing);
  const ask = (row: CommunityRow) => {
    setAsked(row);
    setRemoving(row);
  };

  const find = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get('q') ?? '');
    void router.navigate({ href: hrefOf(viewOf({ show: view.show, q })), resetScroll: false });
  };
  const fields = {
    host,
    account,
    homeShows,
    back: here,
    start: data.typed?.addresses ?? first,
    startAccount: data.typed?.account,
  };
  const names = {
    all: t('home', 'filter.all'),
    home: t('home', `filter.home.${homeShows}`),
    off: t('home', `filter.off.${homeShows}`),
    removed: t('home', 'filter.removed'),
  };
  // Without scripts the form is in the page, with its own refusal.
  const inPlace = !hydrated && (search.add || add);
  return (
    <div className="pb-sections">
      {search.error && !(inPlace && (search.add || refusedField(search.error))) && (
        <Notice tone="danger" role="alert">
          {refusal(t, search.error)}
        </Notice>
      )}
      {inPlace && (
        <div className="adm-no-script">
          <AddInPlace {...fields} add={search.add ? null : add} again={add ? hrefOf(view, { job: add.id }) : here} error={search.error} />
        </div>
      )}
      {/* On the first page alone: a later one is the rest of the list, and its numbers are not counted again. */}
      {totals && <HomeShows shows={homeShows} totals={totals} back={here} />}
      <PageSection title={t('home', 'title')}>
        <div className="ac-tools">
          <form method="get" action={adminPaths.communities} role="search" className="ac-search" onSubmit={find}>
            {view.show !== 'all' && <input type="hidden" name="show" value={view.show} />}
            {/* Keyed by the search in the address, which Back changes too. */}
            <SearchField
              key={view.q}
              name="q"
              aria-label={t('home', 'search')}
              placeholder={t('home', 'search')}
              defaultValue={view.q}
              onClear={() => view.q && void router.navigate({ href: hrefOf({ show: view.show, q: '' }), resetScroll: false })}
              inputProps={{ maxLength: 300 }}
            />
          </form>
          <PressLink href={hrefOf(view, { add: '1' })} variant="primary" onPress={() => openAdd()}>
            {t('home', 'add')}
          </PressLink>
        </div>
        {add && !adding && (
          <div className="adm-needs-script">
            <AddingNotice
              add={add}
              onShow={() => {
                setListed(true);
                setAdding(true);
              }}
            />
          </div>
        )}
        <LinkTabs
          aria-label={t('home', 'filters')}
          variant="segment"
          size="sm"
          phoneOverflow
          className="ac-filters"
          items={filters.map((show) => ({
            to: hrefOf({ show, q: view.q }),
            active: show === view.show,
            label: (
              <>
                {names[show]} {counts && <Badge>{number.format(counts[show])}</Badge>}
              </>
            ),
          }))}
        />
        {rows.length === 0 ? (
          <EmptyState title={t('home', view.show === 'removed' && !view.q ? 'none.removed' : 'none')} />
        ) : (
          <AdminRows label={t('home', 'title')}>
            {rows.map((row) => (
              <Row
                key={row.id}
                row={row}
                shows={homeShows}
                removedOnly={view.show === 'removed'}
                back={here}
                hasAccount={account !== null}
                removeHref={`${hrefOf(view, { remove: row.id })}#${removeFormId}`}
                onAsk={() => ask(row)}
                onAdd={() => openAdd(row.handle)}
                onChanged={() => readAgain(row.id)}
              >
                {!hydrated && removing?.id === row.id && (
                  <div className="adm-no-script">
                    <RemoveInPlace data={subject(row)} path={pathOf(row)} back={here} open />
                  </div>
                )}
              </Row>
            ))}
          </AdminRows>
        )}
        <Pager
          aria-label={t('home', 'pages')}
          first={view.after ? { href: hrefOf({ show: view.show, q: view.q }), label: t('home', 'pages.first') } : undefined}
          next={next ? { href: hrefOf({ ...view, after: next }), label: t('home', 'pages.next') } : undefined}
        />
      </PageSection>
      <AddDialog
        {...fields}
        open={hydrated && adding}
        add={listed ? add : null}
        onAdded={async (href) => {
          const id = new URL(href, window.location.href).searchParams.get('job');
          const started = id ? await loadAdding({ data: { id } }).catch(() => null) : null;
          if (started) setAdd(started);
          setListed(started !== null);
          // In the address, so a reload goes on following it.
          await go(href);
        }}
        onClose={() => {
          setAdding(false);
          // Its outcome has been seen: the page lets it go.
          if (listed && add?.finishedAt) {
            dismiss(add.id);
            void go(here);
          } else if (search.add) void go(hrefOf(view, { job: search.job }));
        }}
      />
      {asked && (
        <RemoveDialog
          key={asked.id}
          data={subject(asked)}
          path={pathOf(asked)}
          back={here}
          open={hydrated && removing !== undefined}
          onClose={() => setRemoving(undefined)}
          onRemoved={() =>
            void readAgain(asked.id).then(() => {
              toast.add(t('home', 'done.removed', { title: titleOf(asked) }), { variant: 'success' });
              focusSoon(rowButton(asked.id, 'restore'));
            })
          }
        />
      )}
    </div>
  );
}
