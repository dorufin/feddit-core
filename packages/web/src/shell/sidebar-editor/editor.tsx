import {
  isExternalHref,
  mergeSidebarLayout,
  topGroup,
  type SidebarEntry,
  type SidebarLayout,
  type SidebarSection,
} from '@feddit-core/schema/sidebar';
import { Badge } from '@feddit-core/ui/components/badge';
import { Button } from '@feddit-core/ui/components/button';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { IconButton } from '@feddit-core/ui/components/icon-button';
import { ChevronDown, ChevronUpIcon, EllipsisIcon, ExternalLinkIcon, HeadingIcon, PlusIcon } from '@feddit-core/ui/components/icons';
import { MinusIcon, sidebarIcons } from '@feddit-core/ui/components/icons-sidebar';
import { Menu } from '@feddit-core/ui/components/menu';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { useBlocker, useRouter } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { translatePlural } from '../../i18n/translate.ts';
import { useTranslate } from '../../i18n/use-translate.ts';
import type { SidebarContent } from '../sidebar.tsx';
import { BuiltinDialog, ConfirmDialog, LinkDialog, SectionDialog } from './dialogs.tsx';
import {
  added,
  addedSection,
  changeCount,
  editedEntry,
  editedSection,
  find,
  freshId,
  moved,
  placed,
  removed,
  type Direction,
} from './draft.ts';
import { entryIcon, entryName, groupName, sectionName } from './names.ts';
import { SidebarPreview, type PreviewViewer } from './preview.tsx';
import { saveSidebarLayout } from './save.ts';
import { useSidebarDraft } from './store.ts';

// The sidebar editor (admin Sidebar tab; mocks A and C, "settings page first"). SidebarEditorList is the editor
// itself, one list mirroring the sidebar with its moves, options, additions and dialogs, working on the shared draft
// (store.ts); the sidebar's own Edit sidebar (round 2) is to draw it again in the sidebar's place. SidebarEditor is the
// settings page around it: the preview by kind of reader, and Save, Discard changes and Restore default.
//
// Moves are Move up and Move down on each row (Mux has no drag and drop): focus stays on the pressed button, or goes
// to the other one at an edge, and a polite live region says where the row went, naming the section when it changed.

/** How long Save and Restore show they are pending at least, from the press: a quicker answer would only flicker. */
const MIN_PENDING_MS = 1000;

type Open =
  | { kind: 'link'; id?: string; group: string }
  | { kind: 'builtin'; id: string }
  | { kind: 'section'; id?: string }
  | { kind: 'delete'; id: string };

const moveId = (id: string, direction: Direction) => `se-move-${id}-${direction}`;
const addLinkId = 'se-add-link';

/** One row of the list: a section's heading, or a row of the top items or of a section (indented). */
type Row = { key: string; depth: 0 | 1; group: string } & ({ entry: SidebarEntry } | { section: SidebarSection });

function rowsOf(layout: SidebarLayout): Row[] {
  return [
    ...layout.top.map((entry): Row => ({ key: entry.id, depth: 0, group: topGroup, entry })),
    ...layout.sections.flatMap((section): Row[] => [
      { key: section.id, depth: 0, group: '', section },
      ...section.items.map((entry): Row => ({ key: entry.id, depth: 1, group: section.id, entry })),
    ]),
  ];
}

/**
 * The editor: every row and section of `layout` in the sidebar's order, a section's rows indented under its heading.
 * Each row has Move up, Move down and Options (Edit, Hide or Show, Delete for an admin's own); under the list, Add
 * link, Add section and Add divider. `narrow`, in the sidebar's place, moves Move up and Move down into Options and
 * makes the three one Add menu. Every change goes through `change`, onto the draft.
 */
export function SidebarEditorList({
  layout,
  change,
  siteName,
  narrow = false,
}: {
  layout: SidebarLayout;
  change: (edit: (layout: SidebarLayout) => SidebarLayout) => void;
  siteName: string;
  /** In the sidebar's place: Move up and Move down in each row's Options, and Add as one menu. */
  narrow?: boolean;
}) {
  const { t } = useTranslate();
  const [open, setOpen] = useState<Open | null>(null);
  const [status, setStatus] = useState('');
  // Where focus goes once the change it follows is drawn: a move's button, or Add link after a deletion.
  const focusAfter = useRef<{ id: string; direction: Direction } | { add: true } | null>(null);
  const said = useRef(0);

  // A polite message, emptied first so the same words twice are read twice.
  const say = (message: string) => {
    setStatus('');
    const turn = ++said.current;
    requestAnimationFrame(() => turn === said.current && setStatus(message));
  };

  // After a move, focus stays on the pressed button, or on the other one once the row reached an edge.
  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (!target) return;
    if ('add' in target) return void document.getElementById(addLinkId)?.focus();
    const other: Direction = target.direction === 'up' ? 'down' : 'up';
    const pressed = document.getElementById(moveId(target.id, target.direction));
    const usable = (button: HTMLElement | null) => button instanceof HTMLButtonElement && !button.disabled;
    (usable(pressed) ? pressed : document.getElementById(moveId(target.id, other)))?.focus();
  }, [layout]);

  const nameOf = (id: string, within = layout) => {
    const found = find(within, id);
    if (!found) return '';
    return found.kind === 'section' ? sectionName(t, found.section, siteName) : entryName(t, found.entry);
  };

  const move = (id: string, direction: Direction) => {
    const next = moved(layout, id, direction);
    if (!next) return;
    const before = find(layout, id);
    const after = find(next, id);
    change((from) => moved(from, id, direction) ?? from);
    // In Options, the menu gives focus back to its button, which stays with the row.
    if (!narrow) focusAfter.current = { id, direction };
    if (!after) return;
    const name = nameOf(id);
    const place = { name, place: after.index + 1, total: after.size };
    if (after.kind === 'entry' && before?.kind === 'entry' && before.group !== after.group)
      say(t('sidebar', 'movedInto', { ...place, section: groupName(t, next, after.group, siteName) }));
    else say(t('sidebar', 'moved', place));
  };

  const toggleHidden = (id: string) => {
    const found = find(layout, id);
    if (!found) return;
    const hidden = found.kind === 'section' ? found.section.hidden : found.entry.hidden;
    const patch = { hidden: hidden ? undefined : true };
    change((from) => (found.kind === 'section' ? editedSection(from, id, patch) : editedEntry(from, id, patch)));
    say(t('sidebar', hidden ? 'shown' : 'hidden', { name: nameOf(id) }));
  };

  const remove = (id: string) => {
    const name = nameOf(id);
    change((from) => removed(from, id));
    setOpen(null);
    focusAfter.current = { add: true };
    say(t('sidebar', 'deleted', { name }));
  };

  const addDivider = () => {
    const id = freshId(layout, 'divider');
    change((from) => added(from, { kind: 'divider', id }, topGroup));
    focusAfter.current = { id, direction: 'up' };
    say(t('sidebar', 'added', { name: t('sidebar', 'row.divider') }));
  };

  const rows = rowsOf(layout);
  const dialog = () => {
    if (!open) return null;
    const close = () => setOpen(null);
    if (open.kind === 'delete') {
      const found = find(layout, open.id);
      return (
        <ConfirmDialog
          title={t('sidebar', 'confirm.delete.title', { name: nameOf(open.id) })}
          body={t(
            'sidebar',
            found?.kind === 'section' && found.section.items.length > 0 ? 'confirm.delete.section' : 'confirm.delete.body',
          )}
          action={t('sidebar', 'confirm.delete.action')}
          onConfirm={() => remove(open.id)}
          onClose={close}
        />
      );
    }
    if (open.kind === 'section') {
      const found = open.id ? find(layout, open.id) : null;
      const section = found?.kind === 'section' ? found.section : undefined;
      return (
        <SectionDialog
          section={section}
          siteName={siteName}
          newId={() => freshId(layout, 'section')}
          onDelete={section?.kind === 'custom' ? () => setOpen({ kind: 'delete', id: section.id }) : undefined}
          onClose={close}
          onDone={(next) => {
            if (section)
              change((from) =>
                editedSection(from, next.id, { label: next.label, audience: next.kind === 'custom' ? next.audience : undefined }),
              );
            else change((from) => addedSection(from, next));
            close();
            say(t('sidebar', section ? 'edited' : 'added', { name: sectionName(t, next, siteName) }));
          }}
        />
      );
    }
    const found = open.id ? find(layout, open.id) : null;
    const entry = found?.kind === 'entry' ? found.entry : undefined;
    if (open.kind === 'builtin') {
      if (entry?.kind !== 'builtin') return null;
      return (
        <BuiltinDialog
          entry={entry}
          onClose={close}
          onDone={(patch) => {
            change((from) => editedEntry(from, entry.id, patch));
            close();
            say(t('sidebar', 'edited', { name: entryName(t, { ...entry, ...patch }) }));
          }}
        />
      );
    }
    const link = entry?.kind === 'link' ? entry : undefined;
    return (
      <LinkDialog
        layout={layout}
        siteName={siteName}
        link={link}
        group={found?.kind === 'entry' ? found.group : open.group}
        newId={() => freshId(layout, 'link')}
        onDelete={link ? () => setOpen({ kind: 'delete', id: link.id }) : undefined}
        onClose={close}
        onDone={(next, group) => {
          if (link)
            change((from) =>
              placed(editedEntry(from, link.id, { icon: undefined, newTab: undefined, audience: undefined, ...next }), link.id, group),
            );
          else change((from) => added(from, next, group));
          close();
          say(t('sidebar', link ? 'edited' : 'added', { name: next.label }));
        }}
      />
    );
  };

  return (
    <div className="se-editor" data-narrow={narrow || undefined}>
      <ol className="se-list" aria-label={t('sidebar', 'list.label')}>
        {rows.map((row) => (
          <EditorRow
            key={row.key}
            row={row}
            name={'section' in row ? sectionName(t, row.section, siteName) : entryName(t, row.entry)}
            canUp={moved(layout, row.key, 'up') !== null}
            canDown={moved(layout, row.key, 'down') !== null}
            onMove={(direction) => move(row.key, direction)}
            onEdit={() => {
              if ('section' in row) setOpen({ kind: 'section', id: row.key });
              else if (row.entry.kind === 'builtin') setOpen({ kind: 'builtin', id: row.key });
              else setOpen({ kind: 'link', id: row.key, group: row.group });
            }}
            onToggleHidden={() => toggleHidden(row.key)}
            onDelete={() => setOpen({ kind: 'delete', id: row.key })}
            onAddLink={() => setOpen({ kind: 'link', group: row.key })}
            narrow={narrow}
          />
        ))}
      </ol>
      <Text size="sm" color="muted" className="se-live" aria-live="polite" aria-atomic="true">
        {status}
      </Text>
      {narrow ? (
        <Menu.Root>
          <Menu.Trigger id={addLinkId} variant="neutral" size="sm" className="se-add__menu">
            <PlusIcon />
            {t('sidebar', 'add')}
          </Menu.Trigger>
          <Menu.Popup placement="top-start">
            <Menu.List aria-label={t('sidebar', 'add')}>
              <Menu.Item id="link" textValue={t('sidebar', 'add.link')} onAction={() => setOpen({ kind: 'link', group: topGroup })}>
                {t('sidebar', 'add.link')}
              </Menu.Item>
              <Menu.Item id="section" textValue={t('sidebar', 'add.section')} onAction={() => setOpen({ kind: 'section' })}>
                {t('sidebar', 'add.section')}
              </Menu.Item>
              <Menu.Item id="divider" textValue={t('sidebar', 'add.divider')} onAction={addDivider}>
                {t('sidebar', 'add.divider')}
              </Menu.Item>
            </Menu.List>
          </Menu.Popup>
        </Menu.Root>
      ) : (
        <div className="se-add">
          <Button id={addLinkId} variant="neutral" size="sm" onActivate={() => setOpen({ kind: 'link', group: topGroup })}>
            <PlusIcon />
            {t('sidebar', 'add.link')}
          </Button>
          <Button variant="neutral" size="sm" onActivate={() => setOpen({ kind: 'section' })}>
            <HeadingIcon />
            {t('sidebar', 'add.section')}
          </Button>
          <Button variant="neutral" size="sm" onActivate={addDivider}>
            <MinusIcon />
            {t('sidebar', 'add.divider')}
          </Button>
        </div>
      )}
      {dialog()}
    </div>
  );
}

/**
 * One row: its icon, its name with who sees it and whether it is hidden, Move up and Move down, and Options. Divider
 * rows have no Edit; the communities list, which is every reader's own, may only move and hide; only an admin's own
 * rows and sections may be deleted. An admin's section with nothing in it says so, with Add link.
 */
function EditorRow({
  row,
  name,
  canUp,
  canDown,
  onMove,
  onEdit,
  onToggleHidden,
  onDelete,
  onAddLink,
  narrow,
}: {
  row: Row;
  name: string;
  canUp: boolean;
  canDown: boolean;
  onMove: (direction: Direction) => void;
  onEdit: () => void;
  onToggleHidden: () => void;
  onDelete: () => void;
  onAddLink: () => void;
  narrow: boolean;
}) {
  const { t } = useTranslate();
  const item = 'entry' in row ? row.entry : row.section;
  const kind = 'section' in row ? 'section' : row.entry.kind;
  const custom = item.kind === 'link' || item.kind === 'divider' || item.kind === 'custom';
  const editable = item.kind !== 'divider' && item.id !== 'community-list';
  const audience = item.kind === 'link' || item.kind === 'custom' ? item.audience : undefined;
  const iconName = 'entry' in row ? entryIcon(t, row.entry) : null;
  const Icon = iconName ? sidebarIcons[iconName] : kind === 'divider' ? MinusIcon : null;
  const empty = 'section' in row && row.section.kind === 'custom' && row.section.items.length === 0;
  return (
    <li className="se-li">
      <div
        className="se-row"
        data-kind={kind}
        data-depth={row.depth}
        data-hidden={item.hidden || undefined}
        data-testid="sidebar-editor-row"
        data-id={row.key}
      >
        <span className="se-row__name">
          {Icon ? (
            <Text color="muted" className="se-row__icon">
              <Icon />
            </Text>
          ) : null}
          <span className="se-row__text">
            <Text
              variant="label"
              size={kind === 'section' ? 'sm' : 'md'}
              color={kind === 'section' || kind === 'divider' ? 'muted' : undefined}
            >
              {name}
            </Text>
            {item.kind === 'link' && isExternalHref(item.href) && (
              <Text color="muted" className="se-row__ext">
                <ExternalLinkIcon aria-label={t('sidebar', 'row.external')} />
              </Text>
            )}
            {audience && audience !== 'everyone' && <Badge tone="neutral">{t('sidebar', `badge.${audience}`)}</Badge>}
            {item.hidden && <Badge tone="neutral">{t('sidebar', 'badge.hidden')}</Badge>}
          </span>
        </span>
        {!narrow && (
          <span className="se-row__moves">
            <IconButton
              id={moveId(row.key, 'up')}
              variant="ghost"
              size="sm"
              disabled={!canUp}
              aria-label={t('sidebar', 'row.moveUp', { name })}
              onActivate={() => onMove('up')}
            >
              <ChevronUpIcon />
            </IconButton>
            <IconButton
              id={moveId(row.key, 'down')}
              variant="ghost"
              size="sm"
              disabled={!canDown}
              aria-label={t('sidebar', 'row.moveDown', { name })}
              onActivate={() => onMove('down')}
            >
              <ChevronDown />
            </IconButton>
          </span>
        )}
        <Menu.Root>
          <Menu.Trigger iconOnly size="sm" variant="ghost" aria-label={t('sidebar', 'row.options', { name })}>
            <EllipsisIcon />
          </Menu.Trigger>
          <Menu.Popup placement="bottom-end">
            <Menu.List aria-label={t('sidebar', 'row.optionsList')}>
              {editable && (
                <Menu.Item id="edit" textValue={t('sidebar', 'row.edit')} onAction={onEdit}>
                  {t('sidebar', 'row.edit')}
                </Menu.Item>
              )}
              {narrow && (
                <Menu.Item id="up" textValue={t('sidebar', 'row.up')} disabled={!canUp} onAction={() => onMove('up')}>
                  {t('sidebar', 'row.up')}
                </Menu.Item>
              )}
              {narrow && (
                <Menu.Item id="down" textValue={t('sidebar', 'row.down')} disabled={!canDown} onAction={() => onMove('down')}>
                  {t('sidebar', 'row.down')}
                </Menu.Item>
              )}
              <Menu.Item id="hide" textValue={t('sidebar', item.hidden ? 'row.show' : 'row.hide')} onAction={onToggleHidden}>
                {t('sidebar', item.hidden ? 'row.show' : 'row.hide')}
              </Menu.Item>
              {custom && (
                <Menu.Item id="delete" textValue={t('sidebar', 'row.delete')} onAction={onDelete}>
                  {t('sidebar', 'row.delete')}
                </Menu.Item>
              )}
            </Menu.List>
          </Menu.Popup>
        </Menu.Root>
      </div>
      {empty && (
        <div className="se-empty">
          <Text size="sm" color="muted">
            {t('sidebar', 'empty.section')}
          </Text>
          <Button variant="ghost" size="sm" onActivate={onAddLink}>
            <PlusIcon />
            {t('sidebar', 'add.link')}
          </Button>
        </div>
      )}
    </li>
  );
}

/** Waits out what is left of MIN_PENDING_MS since `started`. */
const heldFrom = (started: number) => new Promise((resolve) => setTimeout(resolve, Math.max(0, MIN_PENDING_MS - (Date.now() - started))));

/** What Save stores for `layout`: null, which takes the stored layout away, when it is the default. */
export const toSave = (layout: SidebarLayout): SidebarLayout | null =>
  changeCount(mergeSidebarLayout(null), layout) === 0 ? null : layout;

/**
 * Storing for the editor, on the settings page or in the sidebar: `store` saves `layout` (null restores the default),
 * pending (`busy`) for MIN_PENDING_MS at least, and answers whether it was saved. Once saved, the page's data comes
 * again with it, and then the draft goes: kept, it would come back the next time that same layout is the saved one
 * (Save, then Restore default, on a site that had none).
 */
export function useSidebarStore(draft: { discard: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<'save' | 'restore' | null>(null);
  const store = async (layout: SidebarLayout | null, kind: 'save' | 'restore'): Promise<boolean> => {
    if (busy) return false;
    setBusy(kind);
    const started = Date.now();
    const answer = await saveSidebarLayout({ data: { layout } }).catch(() => ({ ok: false }) as const);
    await heldFrom(started);
    if (answer.ok) {
      await router.invalidate();
      draft.discard();
    }
    setBusy(null);
    return answer.ok;
  };
  return { busy, store };
}

/**
 * The settings page's editor: the list beside the preview, then what is unsaved with Save, Discard changes and
 * Restore default. Save stores the draft for everyone (a draft that is the default takes the stored layout away);
 * Restore default, after a danger confirmation, takes it away at once. Leaving with a draft asks first; the draft
 * stays in this tab either way. `saved` is the stored layout, null for none.
 */
export function SidebarEditor({
  saved,
  siteName,
  contents,
}: {
  saved: SidebarLayout | null;
  siteName: string;
  contents: Record<PreviewViewer, SidebarContent>;
}) {
  const { t, locale } = useTranslate();
  const merged = useMemo(() => mergeSidebarLayout(saved), [saved]);
  const draft = useSidebarDraft(merged);
  const { busy, store } = useSidebarStore(draft);
  const [notice, setNotice] = useState<'saved' | 'restored' | 'failed' | null>(null);
  const [restoring, setRestoring] = useState(false);
  const changes = draft.changes;
  // The blocker asks on each navigation, so it reads the count as it is then.
  const dirty = useRef(changes);
  useEffect(() => {
    dirty.current = changes;
  });

  const blocker = useBlocker({ shouldBlockFn: () => dirty.current > 0, enableBeforeUnload: () => dirty.current > 0, withResolver: true });

  const change = (edit: (layout: SidebarLayout) => SidebarLayout) => {
    setNotice(null);
    draft.change(edit);
  };

  const done = (kind: 'save' | 'restore') => async (layout: SidebarLayout | null) => {
    setNotice(null);
    const ok = await store(layout, kind);
    setRestoring(false);
    setNotice(ok ? (kind === 'save' ? 'saved' : 'restored') : 'failed');
  };

  return (
    <div className="adm-page se-page">
      {notice === 'failed' ? (
        <Notice role="alert" tone="danger">
          {t('sidebar', 'failed')}
        </Notice>
      ) : notice ? (
        <Notice role="status" tone="success">
          {t('sidebar', notice)}
        </Notice>
      ) : null}
      <div className="se-split">
        <section className="se-split__list" aria-label={t('sidebar', 'list.label')}>
          <SidebarEditorList layout={draft.layout} change={change} siteName={siteName} />
        </section>
        <SidebarPreview layout={draft.layout} contents={contents} />
      </div>
      <div className="adm-actions se-save">
        {changes > 0 && (
          <Text size="sm" color="muted" className="se-save__note" data-testid="sidebar-unsaved">
            {translatePlural(locale, 'sidebar', 'unsaved', changes)}
          </Text>
        )}
        <Button variant="danger-neutral" onActivate={() => setRestoring(true)} disabled={busy !== null} className="se-save__restore">
          {t('sidebar', 'restore')}
        </Button>
        <Button variant="neutral" onActivate={() => draft.discard()} disabled={changes === 0 || busy !== null}>
          {t('sidebar', 'discard')}
        </Button>
        <Button
          variant="primary"
          onActivate={() => void done('save')(toSave(draft.layout))}
          disabled={changes === 0 && busy !== 'save'}
          pending={busy === 'save'}
        >
          {t('sidebar', 'save')}
        </Button>
      </div>
      {restoring && (
        <ConfirmDialog
          title={t('sidebar', 'restore.title')}
          body={t('sidebar', 'restore.body')}
          action={t('sidebar', 'restore')}
          pending={busy === 'restore'}
          onConfirm={() => void done('restore')(null)}
          onClose={() => setRestoring(false)}
        />
      )}
      {blocker.status === 'blocked' && (
        <Dialog
          open
          onOpenChange={(open) => !open && blocker.reset()}
          title={t('sidebar', 'leave.title')}
          actions={
            <>
              <Button variant="neutral" onActivate={() => blocker.reset()}>
                {t('sidebar', 'leave.stay')}
              </Button>
              <Button variant="primary" onActivate={() => blocker.proceed()}>
                {t('sidebar', 'leave.go')}
              </Button>
            </>
          }
        >
          <Text as="p">{translatePlural(locale, 'sidebar', 'leave.body', changes)}</Text>
        </Dialog>
      )}
    </div>
  );
}
