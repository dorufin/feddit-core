import { addressProblem } from '@feddit-core/core/custom-pages/address';
import type { CustomPageRow } from '@feddit-core/core/custom-pages/read';
import { customCodeText, utf8Bytes } from '@feddit-core/schema/custom-code';
import {
  customPageAddressMax,
  customPageMaxBytes,
  customPageShown,
  customPageTitleMax,
  type CustomPageShown,
} from '@feddit-core/schema/custom-pages';
import type { SiteBrand } from '@feddit-core/schema/site-settings';
import { Breadcrumbs } from '@feddit-core/ui/components/breadcrumbs';
import { Button } from '@feddit-core/ui/components/button';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { EllipsisIcon } from '@feddit-core/ui/components/icons';
import { Menu } from '@feddit-core/ui/components/menu';
import { TextArea } from '@feddit-core/ui/components/mux-text-area';
import { Notice } from '@feddit-core/ui/components/notice';
import { Tabs } from '@feddit-core/ui/components/tabs';
import { Text } from '@feddit-core/ui/components/text';
import { TextField } from '@feddit-core/ui/components/text-field';
import { ToggleButton, ToggleButtonGroup } from '@feddit-core/ui/components/toggle-button-group';
import { toScheme } from '@feddit-core/ui/theme/root';
import { useBlocker, useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { openInRouter } from '../../../../shell/client-links.ts';
import { PageSection } from '../../../../shell/page-section.tsx';
import { adminPaths } from '../../../../shell/paths.ts';
import { usePrefs } from '../../../../shell/prefs.tsx';
import { ConfirmDialog } from '../../../../shell/sidebar-editor/dialogs.tsx';
import { useSize } from '../../-size.ts';
import { StatusBadge } from '../-status.tsx';
import { Preview, PreviewSwitches, type PreviewLook } from './-preview.tsx';
import { deleteCustomPage, saveCustomPage, unpublishCustomPage, type Saved } from './-save.ts';

interface Draft {
  title: string;
  address: string;
  shown: CustomPageShown;
  code: string;
}
/** Another custom page, by the addresses it holds: its draft's and the one it is live at. */
export interface OtherPage {
  title: string;
  addresses: string[];
}

type Refused = { reason: Extract<Saved, { ok: false }>['reason'] | 'failed'; page?: CustomPageRow };

/** How long a save, a publish and an unpublish show they are pending at least: a quicker answer would only flicker. */
const MIN_PENDING_MS = 1000;
/** The preview follows this long after the typing stops. */
const PREVIEW_MS = 400;

const sameDraft = (a: Draft, b: Draft) => a.title === b.title && a.address === b.address && a.shown === b.shown && a.code === b.code;
/** An address as it is typed: a pasted path's slashes go, capitals and spaces turn into what an address may hold. */
const typedAddress = (typed: string) => typed.toLowerCase().trimStart().replace(/^\/+/, '').replace(/\s+/g, '-');
/** The address a title suggests until one is typed. */
const addressFrom = (title: string) =>
  title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .slice(0, customPageAddressMax)
    .replace(/-$/, '');

/** Whether a media query matches: false on the server, which cannot know. */
function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const media = matchMedia(query);
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => matchMedia(query).matches,
    () => false,
  );
}

/** Goes to a line of the code and selects it. */
function toLine(area: HTMLTextAreaElement, line: number) {
  const lines = area.value.split('\n');
  const start = lines.slice(0, line - 1).reduce((sum, each) => sum + each.length + 1, 0);
  area.focus();
  area.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
  area.scrollTop = (line - 4) * parseFloat(getComputedStyle(area).lineHeight);
  area.scrollLeft = 0;
}

/**
 * The editor (mock A, "side by side", 2026-12-24): the page's title, address and form, its code beside the page as
 * visitors will see it (under 1100px the two take turns behind a switch), and at the window's foot where the page
 * stands, with Save draft, Publish and, under More, View, Unpublish and Delete. Save draft changes nothing visitors
 * see; Publish saves first. A save made from an older version than the stored one is refused, and says whose is newer:
 * what was typed stays in the form until its writer chooses. `page` is null for a page that does not exist yet.
 */
export function CustomPageEditor({
  page: loaded,
  code,
  others,
  site,
  onMade,
}: {
  page: CustomPageRow | null;
  code: string;
  others: OtherPage[];
  site: { name: string; host: string; brand: SiteBrand };
  /** A new page has its id, and the address of its editor follows. */
  onMade: (id: string) => void;
}) {
  const { t } = useTranslate();
  const router = useRouter();
  const { prefs } = usePrefs();
  const size = useSize();
  const [page, setPage] = useState(loaded);
  const [first] = useState<Draft>(() => ({
    title: loaded?.title ?? '',
    address: loaded?.address ?? '',
    shown: loaded?.shown ?? 'inside',
    code,
  }));
  const [now, setNow] = useState(first);
  /** The draft as it is stored; for a page not saved yet, what the form opened with. */
  const [stored, setStored] = useState(first);
  const [ownAddress, setOwnAddress] = useState(loaded !== null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState<'save' | 'publish' | 'unpublish' | 'delete' | null>(null);
  const [said, setSaid] = useState<'saved' | 'published' | 'unpublished' | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState<'code' | 'preview'>('code');
  // The viewer's own until a switch is pressed: a phone previews as a phone, in the scheme they read the site in.
  const phone = useMedia('(max-width: 599.98px)');
  const systemDark = useMedia('(prefers-color-scheme: dark)');
  const [chosenLook, setLook] = useState<PreviewLook | null>(null);
  const reads = toScheme(prefs.scheme);
  const look: PreviewLook = chosenLook ?? {
    device: phone ? 'phone' : 'computer',
    scheme: reads === 'dark' || (reads === 'system' && systemDark) ? 'dark' : 'light',
  };
  const area = useRef<HTMLTextAreaElement>(null);
  /** The focus is in the code, and the pointer has not gone to the preview since the last key: the preview is out of reach meanwhile. */
  const [typing, setTyping] = useState(false);
  const fields = useRef<HTMLElement>(null);
  const focusField = (name: 'title' | 'address') => fields.current?.querySelector<HTMLInputElement>(`input[name=${name}]`)?.focus();
  const shownId = useId();

  const bytes = utf8Bytes(customCodeText(now.code));
  const tooLarge = bytes > customPageMaxBytes;
  const [drawn, setDrawn] = useState(first);
  useEffect(() => {
    // Never a page over the limit, which could hold up the browser.
    if (tooLarge) return;
    const wait = setTimeout(() => setDrawn(now), PREVIEW_MS);
    return () => clearTimeout(wait);
  }, [now, tooLarge]);

  const changed = !sameDraft(now, stored);
  const unsaved = useRef(false);
  useEffect(() => {
    unsaved.current = changed;
  });
  const blocker = useBlocker({ shouldBlockFn: () => unsaved.current, enableBeforeUnload: () => unsaved.current, withResolver: true });

  const change = (next: Partial<Draft>) => {
    setNow({ ...now, ...next });
    setSaid(null);
  };

  const wrongAddress = (): string | null => {
    const { address } = now;
    const problem = addressProblem(address);
    if (problem?.kind === 'built-in')
      return t('admin', 'customPages.address.built-in', { address, page: t('admin', `pages.slug.${problem.slug}`) });
    if (problem) return t('admin', `customPages.address.${problem.kind}`, { address, site: site.name });
    const other = others.find(({ addresses }) => addresses.includes(address));
    if (other) return t('admin', 'customPages.address.taken', { address, page: other.title });
    return refused?.reason === 'custom_page.address_taken' && changedAddress === address
      ? t('admin', 'customPages.address.taken', { address, page: t('admin', 'customPages.untitled') })
      : null;
  };
  // An address another admin took since this page was opened: the server's word, for that address alone.
  const [changedAddress, setChangedAddress] = useState<string | null>(null);
  const addressError = wrongAddress();
  const noTitle = now.title.trim() === '';

  /** Runs one write, pending for MIN_PENDING_MS at least; a call that never got through is a refusal too. */
  async function run<T>(kind: NonNullable<typeof busy>, write: () => Promise<T>) {
    setBusy(kind);
    setSaid(null);
    const held = new Promise((resolve) => setTimeout(resolve, MIN_PENDING_MS));
    const answer = await write().catch(() => ({ ok: false, reason: 'failed' }) as const);
    await held;
    setBusy(null);
    return answer;
  }

  async function save(publish: boolean, over: CustomPageRow | null = page) {
    setTried(true);
    if (noTitle) return focusField('title');
    if (addressError) return focusField('address');
    if (tooLarge) {
      flushSync(() => setTab('code'));
      return area.current?.focus();
    }
    setRefused(null);
    const sent = now;
    const answer = await run(publish ? 'publish' : 'save', () =>
      saveCustomPage({ data: { page: over && { id: over.id, version: over.version }, draft: sent, publish } }),
    );
    if (!answer.ok) {
      setRefused(answer);
      if (answer.reason === 'custom_page.address_taken') {
        setChangedAddress(sent.address);
        focusField('address');
      }
      // Deleted by someone else: from here the form is a new page's.
      if (answer.reason === 'target.not_found') setPage(null);
      // Saved, then not published: the draft is stored as it was sent.
      if (
        publish &&
        'page' in answer &&
        answer.page &&
        answer.page.version > (over?.version ?? 0) &&
        answer.reason !== 'custom_page.changed'
      ) {
        setPage(answer.page);
        setStored(sent);
      }
      return;
    }
    setPage(answer.page);
    // As stored: the title without the spaces around it.
    const kept = { ...sent, title: answer.page.title };
    setStored(kept);
    setNow((current) => (sameDraft(current, sent) ? kept : current));
    setSaid(publish ? 'published' : 'saved');
    if (page?.id !== answer.page.id) {
      // The editor's address becomes the new page's. Its data is in hand first, so no loading host takes the editor's place.
      onMade(answer.page.id);
      const to = { to: '/admin/pages/custom/$id', params: { id: answer.page.id } } as const;
      await router.preloadRoute(to);
      await router.navigate({ ...to, replace: true, resetScroll: false, ignoreBlocker: true });
    }
    // The bar's title, the other pages' addresses and the shell's lists come again; the form keeps what it holds.
    void router.invalidate();
  }

  async function unpublish() {
    if (!page) return;
    setRefused(null);
    const answer = await run('unpublish', () => unpublishCustomPage({ data: { id: page.id } }));
    if (!answer.ok) return setRefused(answer);
    // The draft is as it was, but for what someone else saved: the version it is made from stays.
    setPage({ ...answer.page, version: page.version });
    setSaid('unpublished');
    void router.invalidate();
  }

  async function remove() {
    if (!page) return;
    const answer = await run('delete', () => deleteCustomPage({ data: { id: page.id } }));
    if (!answer.ok) {
      setDeleting(false);
      return setRefused(answer);
    }
    await router.navigate({ to: '/admin/pages', search: { deleted: page.title }, ignoreBlocker: true });
  }

  const live = page?.published ?? null;
  const heading = page?.title ?? t('admin', 'customPages.new');
  const full = (address: string) => `${site.host}/${address}`;

  return (
    <div className="adm-page pb-sections cpe">
      <Breadcrumbs
        aria-label={t('admin', 'pages.trail')}
        items={[{ label: t('admin', 'pages.back'), href: adminPaths.pages }, { label: heading }]}
      />
      <section className="pb-section__body pb-panels cpe-fields" ref={fields} aria-label={t('admin', 'customPages.settings')}>
        <TextField
          name="title"
          label={t('admin', 'pages.field.title')}
          value={now.title}
          onChange={(title) => change({ title, ...(!ownAddress && { address: addressFrom(title) }) })}
          maxLength={customPageTitleMax}
          required
          autoComplete="off"
          invalid={tried && noTitle}
          errorMessage={t('admin', 'customPages.field.title.missing')}
        />
        <TextField
          name="address"
          label={t('admin', 'customPages.field.address')}
          value={now.address}
          onChange={(typed) => {
            setOwnAddress(typed !== '');
            change({ address: typedAddress(typed) });
          }}
          maxLength={customPageAddressMax}
          required
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          description={
            addressError
              ? undefined
              : live && live.address !== now.address
                ? t('admin', 'customPages.address.moves', { address: full(now.address), old: live.address })
                : full(now.address)
          }
          invalid={addressError !== null && (tried || now.address !== '')}
          errorMessage={addressError ?? undefined}
        />
        <div className="cpe-field">
          <Text variant="label" size="sm" color="muted" id={shownId}>
            {t('admin', 'customPages.field.shown')}
          </Text>
          <ToggleButtonGroup
            aria-labelledby={shownId}
            selectionMode="single"
            disallowEmptySelection
            selectedIds={[now.shown]}
            onSelectionChange={([next]) => change({ shown: customPageShown.find((shown) => shown === next) ?? now.shown })}
          >
            {customPageShown.map((shown) => (
              <ToggleButton key={shown} id={shown}>
                {t('admin', `customPages.shown.${shown}`, { site: site.name })}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>
      </section>
      <div className="cpe-split" data-tab={tab}>
        <Tabs
          className="cpe-turns"
          aria-label={t('admin', 'pages.tabs')}
          variant="segment"
          value={tab}
          onChange={(next) => setTab(next === 'preview' ? 'preview' : 'code')}
          items={[
            { id: 'code', label: t('admin', 'customPages.code') },
            { id: 'preview', label: t('admin', 'pages.tab.preview') },
          ]}
        />
        <PageSection title={t('admin', 'customPages.code')} className="cpe-code">
          <TextArea.Root value={now.code} onChange={(next) => change({ code: next })} invalid={tooLarge}>
            <TextArea.Label className="pb-sr">{t('admin', 'customPages.code')}</TextArea.Label>
            <TextArea.TextArea
              ref={area}
              name="code"
              wrap="off"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              className="adm-code__area"
              onFocus={() => setTyping(true)}
              onKeyDown={({ key }) => setTyping(key !== 'Tab')}
              // After the event: a page in the preview that took the focus has given it back by then (use-opening.ts).
              onBlur={() => setTimeout(() => setTyping(document.activeElement === area.current))}
            />
            {tooLarge ? (
              <TextArea.Error role="alert">{t('admin', 'customPages.code.tooLarge', { size: size(bytes) })}</TextArea.Error>
            ) : (
              <TextArea.Description>{t('admin', 'customPages.code.size', { size: size(bytes) })}</TextArea.Description>
            )}
          </TextArea.Root>
        </PageSection>
        <PageSection
          title={t('admin', 'pages.tab.preview')}
          end={<PreviewSwitches look={look} onLook={setLook} />}
          open
          className="cpe-preview"
        >
          <Preview
            title={drawn.title}
            address={drawn.address}
            code={drawn.code}
            shown={now.shown}
            look={look}
            brand={site.brand}
            siteName={site.name}
            quiet={typing}
            onReach={(over) => setTyping(!over && document.activeElement === area.current)}
            onLine={(line) => {
              flushSync(() => setTab('code'));
              if (area.current) toLine(area.current, line);
            }}
          />
        </PageSection>
      </div>
      <div className="adm-save cpe-foot">
        {/* Beside the button that was pressed, wherever the page is scrolled. A taken address is said at its field. */}
        {refused && refused.reason !== 'custom_page.address_taken' && (
          <Refusal
            refused={refused}
            busy={busy !== null}
            onMine={() => void save(false, refused.page ?? null)}
            onTheirs={() => {
              // The page comes again whole. What is unsaved goes by this choice, so nothing asks.
              unsaved.current = false;
              window.location.reload();
            }}
          />
        )}
        <div className="cpe-foot__said">
          {page && <StatusBadge status={page.status} />}
          <Text size="sm" color="muted" role="status">
            {said ? t('admin', `customPages.${said}`) : changed ? t('admin', 'customPages.unsaved') : ''}
          </Text>
        </div>
        <div className="cpe-foot__acts">
          {page && (
            <Menu.Root>
              <Menu.Trigger iconOnly variant="ghost" aria-label={t('admin', 'customPages.more')} pending={busy === 'unpublish'}>
                <EllipsisIcon />
              </Menu.Trigger>
              <Menu.Popup placement="top-end">
                <Menu.List aria-label={t('admin', 'customPages.more')}>
                  {live && (
                    <Menu.Item
                      id="view"
                      textValue={t('admin', 'customPages.viewPage')}
                      onAction={() => openInRouter(router, `/${live.address}`)}
                    >
                      {t('admin', 'customPages.viewPage')}
                    </Menu.Item>
                  )}
                  {live && (
                    <Menu.Item id="unpublish" textValue={t('admin', 'pages.unpublish')} onAction={() => void unpublish()}>
                      {t('admin', 'pages.unpublish')}
                    </Menu.Item>
                  )}
                  <Menu.Item id="delete" variant="danger" textValue={t('admin', 'customPages.delete')} onAction={() => setDeleting(true)}>
                    {t('admin', 'customPages.delete')}
                  </Menu.Item>
                </Menu.List>
              </Menu.Popup>
            </Menu.Root>
          )}
          <Button
            variant="neutral"
            onActivate={() => void save(false)}
            pending={busy === 'save'}
            disabled={busy !== null && busy !== 'save'}
          >
            {t('admin', 'pages.save')}
          </Button>
          <Button
            variant="primary"
            onActivate={() => void save(true)}
            pending={busy === 'publish'}
            disabled={busy !== null && busy !== 'publish'}
          >
            {t('admin', 'pages.publish')}
          </Button>
        </div>
      </div>
      {deleting && page && (
        <ConfirmDialog
          title={t('admin', 'customPages.delete.title', { page: page.title })}
          body={live ? t('admin', 'customPages.delete.live', { address: full(live.address) }) : t('admin', 'customPages.delete.draft')}
          action={t('admin', 'customPages.delete')}
          pending={busy === 'delete'}
          onConfirm={() => void remove()}
          onClose={() => setDeleting(false)}
        />
      )}
      {blocker.status === 'blocked' && (
        <Dialog
          open
          onOpenChange={(open) => !open && blocker.reset()}
          title={t('admin', 'customPages.leave.title')}
          actions={
            <>
              <Button variant="neutral" onActivate={() => blocker.reset()}>
                {t('admin', 'customPages.leave.stay')}
              </Button>
              <Button variant="primary" onActivate={() => blocker.proceed()}>
                {t('admin', 'customPages.leave.go')}
              </Button>
            </>
          }
        >
          <Text as="p">{t('admin', 'customPages.leave.body')}</Text>
        </Dialog>
      )}
    </div>
  );
}

/** Why the last write did nothing, in the foot, and for a newer save of someone else's, whose version to keep. */
function Refusal({
  refused: { reason, page },
  busy,
  onMine,
  onTheirs,
}: {
  refused: Refused;
  busy: boolean;
  onMine: () => void;
  onTheirs: () => void;
}) {
  const { t } = useTranslate();
  if (reason === 'custom_page.changed' && page)
    return (
      <Notice
        className="cpe-foot__why"
        role="alert"
        tone="warning"
        title={t('admin', 'customPages.changed.title')}
        action={
          <>
            <Button variant="neutral" size="sm" onActivate={onMine} disabled={busy}>
              {t('admin', 'customPages.changed.mine')}
            </Button>
            <Button variant="neutral" size="sm" onActivate={onTheirs} disabled={busy}>
              {t('admin', 'customPages.changed.theirs')}
            </Button>
          </>
        }
      >
        {t('admin', 'customPages.changed', { who: `@${page.edited.by}` })}
      </Notice>
    );
  const said =
    reason === 'target.not_found'
      ? 'customPages.gone'
      : reason === 'custom_page.limit'
        ? 'customPages.limit'
        : reason === 'custom_page.address_reserved'
          ? 'customPages.failed.publish'
          : 'customPages.failed';
  return (
    <Notice className="cpe-foot__why" role="alert" tone="danger">
      {t('admin', said)}
    </Notice>
  );
}
