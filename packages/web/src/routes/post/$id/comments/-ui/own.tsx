import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { CommentBox } from '@feddit-core/ui/components/comment-box';
import type { CommentMenuItem, CommentMenuSection } from '@feddit-core/ui/components/comment-thread';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { useToast } from '@feddit-core/ui/components/toast';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import type { CommentView } from '@feddit-core/schema/views';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslate } from '../../../../../i18n/use-translate.ts';
import { useMarkdownHelp } from '../../../../../shell/markdown-help.ts';
import { held } from '../../../-ui/held.ts';
import type { ThreadData } from '../-thread.ts';
import { errorKey, type CommentError } from './errors.ts';
import { sendComment } from './send.ts';
import type { useWriting } from './writing.ts';

// The author's own Edit, Delete and Restore in the thread (items 13 and 18, mock A). Edit and Delete sit in the
// comment's More actions menu under "Your comment": Edit opens the field in the row, in place of the text, and
// Delete asks in a Dialog. A deleted comment of theirs has Restore on its row. Each is a plain form post to
// /post/<id>/comments (intent edit, delete or restore, the comment in the address), so without scripts the row
// has Edit and Delete as links instead: ?edit=<id> renders the field open, ?delete=<id> the question in the row.
// Once hydrated the forms post by fetch, the buttons pending for at least MIN_PENDING_MS, and what happened is
// said politely. The field is the box a reply is written in too (CommentBox), one of them open at a time (writing.ts).

/** The page's address with `edit`, `delete` or `reply` set to `id`, or none of them, keeping the sort and page; at the comment. */
export function ownHref(
  here: string,
  search: { sort: string; after: string | null },
  set: { edit?: string; delete?: string; reply?: string },
  id: string,
) {
  const params = new URLSearchParams({ sort: search.sort, ...(search.after && { after: search.after }), ...set });
  return `${here}?${params}#comment-${id}`;
}

/**
 * Everything a thread needs for the viewer's own comments: the menu's "Your comment" section (`sectionOf`), the
 * open field (`editing`, for CommentThread), what goes in a row's action row (`rowActions`: Restore, the links and
 * the question without scripts, "Saved."), and the Delete dialog and the polite status (`overlays`).
 */
export function useOwnComments({
  data,
  here,
  asked,
  writing,
}: {
  data: ThreadData;
  /** This page's path, for the links without scripts. */
  here: string;
  /** The comment whose question is open as the page loads (?delete=, without scripts). */
  asked: string | null;
  writing: ReturnType<typeof useWriting>;
}) {
  const { t, locale } = useTranslate();
  const router = useRouter();
  const toast = useToast();
  const markdown = useMarkdownHelp();
  const hydrated = useHydrated();
  const { postId, own } = data;
  const focusId = data.focus?.id ?? null;
  const editing = writing.now?.kind === 'edit' ? writing.now.id : null;
  const [saving, setSaving] = useState(false);
  // What an edit closed without saving held, by comment, for as long as the page is open.
  const drafts = useRef(new Map<string, string>());
  const [editError, setEditError] = useState<CommentError>();
  const [asking, setAsking] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<CommentError>();
  const [restoring, setRestoring] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; error: CommentError } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  // Where focus goes once the page shows what an action did: the row's menu button or its Restore.
  const [focusNext, setFocusNext] = useState<{ id: string; target: 'menu' | 'restore' } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Runs again when the data comes back, so a row that has only now become a tombstone is found.
  useEffect(() => {
    if (!focusNext) return;
    const selector = { menu: '.pb-comment__menu', restore: '.th-restore button' }[focusNext.target];
    const found = document.querySelector<HTMLElement>(`#comment-${CSS.escape(focusNext.id)} > .pb-comment__main ${selector}`);
    if (!found) return;
    found.focus({ preventScroll: true });
    setFocusNext(null);
  }, [focusNext, data]);

  const tell = (text: string) => {
    clearTimeout(timer.current);
    setStatus(text);
    timer.current = setTimeout(() => {
      setStatus('');
      setSaved(null);
    }, 4000);
  };

  /** The form address for one comment: the comment and the page in the query, as the endpoint reads them. */
  const address = useCallback(
    (intent: 'edit' | 'delete' | 'restore', id: string) =>
      `/post/${postId}/comments?${new URLSearchParams({ intent, comment: id, ...(focusId && { focus: focusId }) })}`,
    [postId, focusId],
  );
  const plainHref = useCallback(
    (set: { edit?: string; delete?: string }, id: string) => ownHref(here, { sort: data.sort, after: data.after }, set, id),
    [here, data.sort, data.after],
  );

  async function save(id: string, body: string) {
    setSaving(true);
    setEditError(undefined);
    writing.hold(true);
    const answer = await held(sendComment(address('edit', id), { body }));
    if ('error' in answer) {
      setEditError(answer.error);
      if (!writing.drawn()) toast.add(t('comments', errorKey(answer.error)), { variant: 'danger' });
    } else {
      drafts.current.delete(id);
      // It is saved, also when the page cannot be loaded again just now.
      await router.invalidate().catch(() => undefined);
    }
    setSaving(false);
    writing.hold(false);
    if ('error' in answer) return;
    writing.done();
    setFocusNext({ id, target: 'menu' });
    setSaved(id);
    tell(t('comments', 'own.saved'));
  }

  async function remove() {
    if (!asking || deleting) return;
    const id = asking;
    setDeleting(true);
    setDeleteError(undefined);
    const answer = await held(sendComment(address('delete', id), {}));
    if ('error' in answer) {
      setDeleteError(answer.error);
      setDeleting(false);
      return;
    }
    await router.invalidate();
    setDeleting(false);
    setAsking(null);
    if (editing === id) writing.done();
    setFocusNext({ id, target: 'restore' });
    tell(t('comments', 'own.deleted'));
  }

  async function restore(id: string) {
    if (restoring) return;
    setRestoring(id);
    setRowError(null);
    const answer = await held(sendComment(address('restore', id), {}));
    if ('error' in answer) {
      setRowError({ id, error: answer.error });
      setRestoring(null);
      return;
    }
    await router.invalidate();
    setRestoring(null);
    setFocusNext({ id, target: 'menu' });
    tell(t('comments', 'own.restored'));
  }

  const open = (id: string) => {
    setEditError(undefined);
    // The menu runs this as it closes, in an effect, where the page cannot be drawn at once.
    queueMicrotask(() => writing.open({ kind: 'edit', id }));
  };
  const cancel = (id: string) => {
    setEditError(undefined);
    void writing.close(() => setFocusNext({ id, target: 'menu' }));
  };
  const ask = (id: string) => {
    setDeleteError(undefined);
    setAsking(id);
  };
  // The menu's items and the rows' Restore call the latest of these, so what the rows draw keeps its identity (their memo).
  const actions = useRef({ open, ask, restore, save, cancel });
  actions.current = { open, ask, restore, save, cancel };

  const live = (comment: CommentView) => comment.mine === true && !comment.deleted && !comment.removed;

  const sectionOf = useCallback(
    (comment: CommentView): CommentMenuSection | null => {
      if (!live(comment)) return null;
      const items: CommentMenuItem[] = [
        ...(own[comment.id] !== undefined
          ? [{ id: `edit-${comment.id}`, label: t('comments', 'own.edit'), onAction: () => actions.current.open(comment.id) }]
          : []),
        {
          id: `delete-${comment.id}`,
          label: t('comments', 'own.delete'),
          onAction: () => actions.current.ask(comment.id),
          variant: 'danger',
        },
      ];
      return { id: 'own', title: t('comments', 'own.group'), items };
    },
    // oxlint-disable-next-line react/exhaustive-deps
    [own, locale],
  );

  const bodyMd = editing === null ? undefined : own[editing];
  const shownError = editError && t('comments', errorKey(editError));
  const editor = useMemo(
    () =>
      editing !== null && bodyMd !== undefined
        ? {
            id: editing,
            editor: (
              <CommentBox
                key={editing}
                label={t('comments', 'own.editLabel')}
                text={() => drafts.current.get(editing) ?? bodyMd}
                onText={(text) => drafts.current.set(editing, text)}
                markdown={markdown}
                submit={t('comments', 'own.save')}
                cancel={t('modlog', 'panel.cancel')}
                onSend={(body) => void actions.current.save(editing, body)}
                onCancel={() => actions.current.cancel(editing)}
                action={address('edit', editing)}
                cancelHref={`${here}?${new URLSearchParams({ sort: data.sort, ...(data.after && { after: data.after }) })}#comment-${editing}`}
                pending={saving}
                error={shownError}
              />
            ),
          }
        : null,
    // The words are the locale's.
    // oxlint-disable-next-line react/exhaustive-deps
    [editing, bodyMd, saving, shownError, address, here, data.sort, data.after],
  );

  /** What the viewer's own comment adds to its action row; null on anyone else's. */
  const rowActions = useCallback(
    (comment: CommentView): ReactNode => {
      if (comment.mine !== true || comment.removed) return null;
      const error = rowError?.id === comment.id ? t('comments', errorKey(rowError.error)) : null;
      if (comment.deleted) {
        const busy = restoring === comment.id;
        return (
          <>
            <form
              className="th-restore"
              method="post"
              action={address('restore', comment.id)}
              onSubmit={(event) => {
                if (!hydrated) return;
                event.preventDefault();
                void actions.current.restore(comment.id);
              }}
            >
              <Button type="submit" variant="ghost" size="xs" pending={busy} showTextWhileLoading aria-busy={busy || undefined}>
                {t('posts', 'action.restore')}
              </Button>
            </form>
            {error && (
              <Text size="sm" color="muted" role="alert" className="pb-comment__notice">
                {error}
              </Text>
            )}
          </>
        );
      }
      // The question without scripts (?delete=): Delete a plain post, Cancel a link back.
      if (asked === comment.id)
        return (
          <form className="th-ask" method="post" action={address('delete', comment.id)}>
            <Text size="sm" variant="label">
              {t('comments', 'own.deleteAsk')}
            </Text>
            <Button type="submit" variant="danger" size="xs">
              {t('comments', 'own.delete')}
            </Button>
            <ButtonLink href={plainHref({}, comment.id)} variant="ghost" size="xs">
              {t('modlog', 'panel.cancel')}
            </ButtonLink>
          </form>
        );
      return (
        <>
          {/* Without scripts the menu cannot open: Edit and Delete as links, hidden while scripts run and gone once hydrated. */}
          {!hydrated && (
            <span className="th-row-fallback">
              {own[comment.id] !== undefined && (
                <ButtonLink href={plainHref({ edit: comment.id }, comment.id)} variant="ghost" size="xs">
                  {t('comments', 'own.edit')}
                </ButtonLink>
              )}
              <ButtonLink href={plainHref({ delete: comment.id }, comment.id)} variant="danger-ghost" size="xs">
                {t('comments', 'own.delete')}
              </ButtonLink>
            </span>
          )}
          {saved === comment.id && (
            <Text size="sm" color="muted" className="pb-comment__notice" aria-hidden="true">
              {t('comments', 'own.saved')}
            </Text>
          )}
        </>
      );
    },
    // oxlint-disable-next-line react/exhaustive-deps
    [own, restoring, rowError, saved, asked, hydrated, address, plainHref, locale],
  );

  const overlays = (
    <>
      {asking && (
        <Dialog
          open
          onOpenChange={(next) => !next && !deleting && setAsking(null)}
          title={t('comments', 'own.deleteTitle')}
          actions={
            <>
              <Button variant="neutral" onActivate={() => setAsking(null)} disabled={deleting}>
                {t('modlog', 'panel.cancel')}
              </Button>
              <Button variant="danger" onActivate={() => void remove()} pending={deleting} aria-busy={deleting || undefined}>
                {t('comments', 'own.deleteConfirm')}
              </Button>
            </>
          }
        >
          <Text as="p">{t('comments', 'own.deleteBody')}</Text>
          {deleteError && (
            <Notice tone="danger" role="alert">
              {t('comments', errorKey(deleteError))}
            </Notice>
          )}
        </Dialog>
      )}
      <Text role="status" className="pb-sr">
        {status}
      </Text>
    </>
  );

  return { sectionOf, editing: editor, rowActions, overlays };
}
