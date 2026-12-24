import {
  directoryHref,
  directorySorts,
  effectiveNsfw,
  nsfwModes,
  resolveDirectoryQuery,
  scopes,
  type DirectoryQuery,
  type DirectorySearch,
} from '@feddit-core/core/directory/input';
import { Badge } from '@feddit-core/ui/components/badge';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { LeadIn } from '@feddit-core/ui/components/lead-in';
import { CommunityList, type CommunityListItem, type CommunityView } from '@feddit-core/ui/components/community-list';
import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { FactList } from '@feddit-core/ui/components/fact-list';
import { BidiText, Handle, handleHost } from '@feddit-core/ui/components/handle';
import { BulletListIcon, LayoutGridIcon, LogInIcon, PlusIcon } from '@feddit-core/ui/components/icons';
import { JoinButton } from '@feddit-core/ui/components/join-button';
import { Link } from '@feddit-core/ui/components/link';
import { LinkTabs } from '@feddit-core/ui/components/link-tabs';
import { Notice } from '@feddit-core/ui/components/notice';
import { Pager } from '@feddit-core/ui/components/pager';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { SearchField } from '@feddit-core/ui/components/search-field';
import { Text } from '@feddit-core/ui/components/text';
import { Time } from '@feddit-core/ui/components/time';
import { Fragment, useState, type ReactNode } from 'react';
import { translatePlural } from '../../../i18n/translate.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { useViewState } from '../../../shell/kept-page.ts';
import { communityPath, directoryPaths, newCommunityPath } from '../../../shell/paths.ts';
import { PinToggle } from '../../../shell/pin-toggle.tsx';
import { Rail } from '../../../shell/rail.tsx';
import { RailInfo } from '../../../shell/rail-info.tsx';
import { ViewHeader } from '../../../shell/view-header.tsx';
import { ViewPicker } from '../../../shell/view-switch.tsx';
import type { DirectoryData } from '../-load.ts';
import { storeView } from '../-view.ts';
import { asDirectoryError, errorKey, type DirectoryError } from './errors.ts';
import { FollowForm } from './follow-form.tsx';
import { PinnedGroup, rowPinId, useShellPins } from './pin-controls.tsx';

type DirectoryRow = DirectoryData['rows'][number];

// The community directory (Commons, the mock's CommunitiesView): its name in the view header, the
// scope, sort and NSFW choices as link tabs with the View menu (List or Cards), one GET search form
// around a Mux SearchField, then the communities as rows or cards, and the rail's facts. The
// choices, the search and Join, Leave and Cancel all work before the page hydrates and without
// script (Join and its siblings are form posts); hydrated, they post by fetch and the page reloads
// its data. List or Cards needs script to change, and is kept in this browser (-view.ts).

const here = '/communities';
const scopeKey = { all: 'directory.scope.all', local: 'directory.scope.local' } as const;
const sortKey = {
  subscribers: 'directory.sort.subscribers',
  active: 'directory.sort.active',
  newest: 'directory.sort.newest',
  name: 'directory.sort.name',
} as const;
const nsfwKey = { hide: 'directory.nsfw.hide', show: 'directory.nsfw.show', only: 'directory.nsfw.only' } as const;

/** A message whose {placeholders} are elements: the age of a copy is a <time>. */
function rich(message: string, parts: Record<string, ReactNode>): ReactNode[] {
  return message.split(/(\{\w+\})/).map((piece, index) => {
    const name = /^\{(\w+)\}$/.exec(piece)?.[1];
    return <Fragment key={index}>{name !== undefined && name in parts ? parts[name] : piece}</Fragment>;
  });
}

/**
 * The directory. While another scope, sort, search or page loads (route.tsx), `data` is the last one's, `pending`
 * the address being loaded, which the tabs, links and search follow, and `loading` stands in for the list.
 */
export function DirectoryPage({
  data,
  error: fromAddress,
  pending,
  loading,
}: {
  data: DirectoryData;
  error: string | undefined;
  pending?: DirectorySearch | undefined;
  loading?: ReactNode;
}) {
  const { t, locale } = useTranslate();
  useRouteHydrated();
  // The loader reads the view from the cookie; a choice made on this page wins until the page is left.
  const [chosen, setChosen] = useState<CommunityView>();
  const view = chosen ?? data.view;
  // The communities whose Join, Leave or Cancel is on its way. Kept here, not in the row: List and Cards draw
  // different rows, so a switch remounts each action, and the post must stay pending through it.
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const busyFor = (id: string) => (on: boolean) =>
    setBusy((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  // As the loader applies it: NSFW is Hide for a viewer who has not declared 16+ (nsfwControls says they have).
  const query = pending
    ? (({ nsfw, ...rest }) => ({ ...rest, nsfw: effectiveNsfw({ nsfw }, { declared: data.nsfwControls }) }))(resolveDirectoryQuery(pending))
    : data.query;
  const number = new Intl.NumberFormat(locale);
  const href = (change: Partial<DirectoryQuery>) => directoryHref(here, { ...query, page: 1, ...change });
  // Where a join sends the browser back to (without script), and where a signed-out visitor returns after signing in.
  const current = directoryHref(here, query);
  // A refused Join belongs to the list it was pressed on: another scope, sort, search or page starts clear.
  const [refused, setRefused] = useViewState<DirectoryError | undefined>(current, undefined);
  const error = refused ?? asDirectoryError(fromAddress);
  const now = new Date(data.now);
  const pinned = new Set(data.pinned);
  // The viewer's pinned communities, in the sidebar's order, above the first page of an unfiltered list, in the
  // list's scope (under Local, the local ones) and under the directory's own rules, which the loader applies to
  // the viewer's pins (listedPins): a pin on a blocked host or behind the age gate stays out. Every pin the shell
  // has, so a pin past this page still shows.
  const shellPins = useShellPins();
  const listed = new Set(data.listedPins);
  const pins = shellPins.filter((community) => listed.has(community.id) && (query.scope !== 'local' || community.local));
  const showPins = data.signedIn && pins.length > 0 && data.page === 1 && query.q === '';
  // Where a pinned row went, said politely; kept here, as the group goes with its last pin.
  const [pinStatus, setPinStatus] = useState('');

  const items: CommunityListItem[] = data.rows.map((row) => {
    const linkId = `dir-${row.actor.id}`;
    const { actor } = row;
    return {
      id: actor.id,
      href: communityPath(actor),
      linkId,
      title: <BidiText text={actor.displayName ?? actor.name} />,
      handle: actor.handle,
      initial: row.initial,
      iconSrc: row.iconSrc,
      meta: (
        <>
          <Handle prefix="!" handle={actor.handle} />
          {' · '}
          {translatePlural(locale, 'directory', 'directory.row.subscribers', row.subscribers)}
          {' · '}
          {translatePlural(locale, 'directory', 'directory.row.active', row.active)}
        </>
      ),
      badges: row.sensitive ? <Badge kind="nsfw">{t('directory', 'directory.row.nsfw')}</Badge> : undefined,
      about: row.excerpt ?? undefined,
      note: actor.local ? undefined : <Source row={row} now={now} />,
      action: (
        <Action
          row={row}
          linkId={linkId}
          signedIn={data.signedIn}
          pinned={pinned.has(actor.id)}
          next={current}
          busy={busy.has(actor.id)}
          onBusy={busyFor(actor.id)}
          onError={setRefused}
        />
      ),
    };
  });

  const choose = (next: CommunityView) => {
    setChosen(next);
    storeView(next);
  };

  return (
    <>
      <main className="pb-page dir" aria-busy={loading ? true : undefined}>
        <ViewHeader
          root
          title={
            <Text as="h1" variant="label" size="md" className="dir-title">
              {t('directory', 'directory.title')}
            </Text>
          }
          trailing={
            <RailInfo label={t('directory', 'directory.rail.label')}>
              <DirectoryPanel counts={data.counts} />
            </RailInfo>
          }
        />
        <div className="dir-toolbar">
          <LinkTabs
            aria-label={t('directory', 'directory.scope.group')}
            variant="segment"
            size="sm"
            className="dir-seg"
            items={scopes.map((scope) => ({
              to: href({ scope }),
              label: t('directory', scopeKey[scope], { count: number.format(data.counts[scope]) }),
              active: query.scope === scope,
            }))}
          />
          <LinkTabs
            aria-label={t('directory', 'directory.sort.group')}
            variant="segment"
            size="sm"
            className="dir-seg"
            items={directorySorts.map((sort) => ({
              to: href({ sort }),
              label: t('directory', sortKey[sort]),
              active: query.sort === sort,
            }))}
          />
          {data.nsfwControls && (
            <LinkTabs
              aria-label={t('directory', 'directory.nsfw.group')}
              variant="segment"
              size="sm"
              className="dir-seg"
              items={nsfwModes.map((nsfw) => ({ to: href({ nsfw }), label: t('directory', nsfwKey[nsfw]), active: query.nsfw === nsfw }))}
            />
          )}
          {data.offerCreate && (
            // Mux UI: a link, since it goes to a page, in Button's look, as the rows' Sign in to join.
            <ButtonLink href={newCommunityPath} variant="neutral" size="sm">
              <PlusIcon />
              {t('directory', 'directory.new')}
            </ButtonLink>
          )}
          {/* Not in the view header, as in the mock: on a phone the bar has no room beside the drawer's button. */}
          <ViewPicker
            className="dir-view"
            title={t('directory', 'directory.view.group')}
            views={[
              { id: 'list', label: t('directory', 'directory.view.list'), icon: BulletListIcon },
              { id: 'cards', label: t('directory', 'directory.view.cards'), icon: LayoutGridIcon },
            ]}
            view={view}
            onChange={choose}
          />
        </div>

        {/* A GET form, so a search works without script; the hidden fields keep the scope, sort and NSFW choice. */}
        <form className="dir-search" method="get" action={here} role="search">
          {query.scope !== 'all' && <input type="hidden" name="scope" value={query.scope} />}
          {query.sort !== 'subscribers' && <input type="hidden" name="sort" value={query.sort} />}
          {query.nsfw !== 'hide' && <input type="hidden" name="nsfw" value={query.nsfw} />}
          <SearchField
            className="dir-q"
            aria-label={t('directory', 'directory.search.label')}
            name="q"
            defaultValue={query.q}
            placeholder={t('directory', 'directory.search.placeholder')}
            inputProps={{ maxLength: 100 }}
          />
          <Button type="submit">{t('directory', 'directory.search.submit')}</Button>
        </form>
        {data.lookup && (
          <LeadIn text={t('directory', 'directory.hint.lookup')}>
            <ButtonLink href={`${directoryPaths.find}?q=${encodeURIComponent(query.q)}`} variant="neutral">
              {t('directory', 'directory.hint.find')}
            </ButtonLink>
          </LeadIn>
        )}
        {error && (
          <Notice tone="danger" role="alert">
            {t('directory', errorKey(error))}
          </Notice>
        )}

        {data.signedIn && (
          <Text role="status" className="pb-sr">
            {pinStatus}
          </Text>
        )}
        {loading ?? (
          <>
            {showPins && (
              // A move goes one place in the whole order: past a pin the scope hides, it would seem to do nothing.
              <PinnedGroup pinned={pins} movable={pins.length === shellPins.length} view={view} next={current} onStatus={setPinStatus} />
            )}
            {data.rows.length === 0 ? (
              <EmptyState
                title={t('directory', 'directory.empty.title')}
                action={
                  <ButtonLink href={directoryPaths.find} variant="neutral" size="sm">
                    {t('directory', 'directory.empty.find')}
                  </ButtonLink>
                }
              >
                {t('directory', 'directory.empty.body')}
              </EmptyState>
            ) : (
              <CommunityList view={view} label={t('directory', 'directory.table.label')} items={items} />
            )}

            <Pager
              aria-label={t('directory', 'directory.pages.label')}
              {...(data.page > 1 && {
                previous: { href: directoryHref(here, { ...query, page: data.page - 1 }), label: t('directory', 'directory.page.prev') },
              })}
              {...(data.hasNext && {
                next: { href: directoryHref(here, { ...query, page: data.page + 1 }), label: t('directory', 'directory.page.next') },
              })}
            />
          </>
        )}

        <footer className="dir-notes">
          <Text as="p" size="sm" color="muted" id="dir-note-counts">
            {t('directory', 'directory.foot.counts')}
          </Text>
          {data.nsfwControls && (
            <Text as="p" size="sm" color="muted" id="dir-note-nsfw">
              {t('directory', 'directory.foot.nsfw')}
            </Text>
          )}
        </footer>
      </main>
      <Rail label={t('directory', 'directory.rail.label')}>
        <DirectoryPanel counts={data.counts} />
      </Rail>
    </>
  );
}

/**
 * The directory's rail panel: how many communities are on this server and how many from others, and how one
 * from another server comes to be listed. The view header's info button opens it where the rail has given way.
 */
function DirectoryPanel({ counts }: { counts: { local: number; all: number } }) {
  const { t, locale } = useTranslate();
  const number = new Intl.NumberFormat(locale);
  return (
    <RailPanel title={t('directory', 'directory.rail.title')}>
      <FactList
        size="xs"
        items={[
          { key: 'local', label: t('directory', 'directory.rail.local'), value: number.format(counts.local) },
          { key: 'remote', label: t('directory', 'directory.rail.remote'), value: number.format(counts.all - counts.local) },
        ]}
      />
      <Text as="p" size="sm" color="muted">
        {t('directory', 'directory.rail.note')} <Link href={directoryPaths.find}>{t('directory', 'directory.rail.find')}</Link>
      </Text>
    </RailPanel>
  );
}

/** Where a remote community's copy comes from, and how fresh it is. */
function Source({ row, now }: { row: DirectoryRow; now: Date }) {
  const { t, locale } = useTranslate();
  // The server after the handle's last @, isolated and without directional controls: a username can hold an @ too.
  const host = <BidiText text={handleHost(row.actor.handle)} />;
  return row.refreshedAt
    ? rich(t('directory', 'directory.row.remote', { host: '{host}', time: '{time}' }), {
        host,
        time: <Time iso={row.refreshedAt} locale={locale} now={now} />,
      })
    : rich(t('directory', 'directory.row.remoteCopy', { host: '{host}' }), { host });
}

/** Join, Joined (leave) or Pending (cancel the request) as a form; signed out, a link to sign in. */
function Action({
  row,
  linkId,
  signedIn,
  pinned,
  next,
  busy,
  onBusy,
  onError,
}: {
  row: DirectoryRow;
  linkId: string;
  signedIn: boolean;
  pinned: boolean;
  next: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onError: (error: DirectoryError | undefined) => void;
}) {
  const { t } = useTranslate();
  if (!signedIn)
    return (
      <ButtonLink
        href={`/auth/sign-in?redirect=${encodeURIComponent(next)}`}
        variant="neutral"
        size="sm"
        className="dir-signin"
        aria-describedby={linkId}
      >
        <LogInIcon />
        {t('directory', 'directory.row.signIn')}
      </ButtonLink>
    );
  const state = row.follow === 'accepted' ? 'joined' : row.follow === 'pending' ? 'pending' : 'none';
  const join = (
    <FollowForm
      community={row.actor.id}
      intent={state === 'none' ? 'join' : 'leave'}
      next={next}
      busy={busy}
      onBusy={onBusy}
      onError={onError}
    >
      <JoinButton
        state={state}
        size="sm"
        quiet
        busy={busy}
        describedBy={linkId}
        labels={{
          join: t('directory', 'directory.row.join'),
          joined: t('directory', 'directory.row.joined'),
          leave: t('directory', 'directory.row.leave'),
          pending: t('directory', 'directory.row.pending'),
          cancel: t('directory', 'directory.row.cancel'),
        }}
      />
    </FollowForm>
  );
  // The star before Join, for a community the viewer follows or asked to join (shell/pin-toggle.tsx). One wrapper in
  // every state, so joining or leaving never remounts the Join form under the press.
  return (
    <span className="dir-pin__actions">
      {state === 'none' ? null : (
        <PinToggle community={row.actor} pinned={pinned} next={next} id={rowPinId(row.actor.id)} describedBy={linkId} />
      )}
      {join}
    </span>
  );
}
