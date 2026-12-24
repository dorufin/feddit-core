import type { PostView } from '@feddit-core/schema/views';
import { MoreTriggerIcon, PostSourceItem } from '@feddit-core/ui/components/feed-row-actions';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { BookmarkIcon, FlagIcon, PencilIcon, Trash2Icon, UserXIcon } from '@feddit-core/ui/components/icons';
import { Menu } from '@feddit-core/ui/components/menu';
import { Notice } from '@feddit-core/ui/components/notice';
import { markConfirm, type useSaveConfirm } from '@feddit-core/ui/components/save-confirm.ts';
import { Text } from '@feddit-core/ui/components/text';
import { useToast } from '@feddit-core/ui/components/toast';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { openInRouter } from '../../../shell/client-links.ts';
import type { ContentActionProps } from '../../-actions/props.ts';
import { useReportDialog } from '../../report/-ui/report-control.tsx';
import { failureKey, requestSave } from '../../saved/-ui/save-request.ts';
import { blockError } from '../../settings/blocks/-ui/errors.ts';
import { followBlock, hereNow, sendBlock } from '../../settings/blocks/-ui/block-form.tsx';
import { PostBlock } from './actions/block.tsx';
import { postMenuActions, sourceOf } from './actions/menu-actions.ts';
import { PostReport } from './actions/report.tsx';
import { PostSave } from './actions/save.tsx';
import { ActionForm, sendPostAction } from './action-form.tsx';
import { errorKey, type PostError } from './errors.ts';
import { MIN_PENDING_MS } from './follow-thread.tsx';

// A post's More menu at the end of its view header: Open at source, for any reader of a post from another server; then,
// for a signed-in viewer, Save (Saved once saved), Report and, apart, Block, or the author's Edit and Delete, apart, each
// as its form or link below the post does without scripts. The menu needs scripts, so the trigger is hidden without them (post.css) and disabled until the page has hydrated;
// the forms stand in for it (PostMenuFallback), hidden whenever scripts run, so nothing moves as the page hydrates.

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The ⋯ trigger and its menu. Choosing an item closes the menu, gives focus back to the trigger, and only then
 * runs the item, so Report's dialog gives focus back to the trigger too (as a comment's menu does). Save and Block
 * post as their forms do: the trigger is busy until the answer is in (a second of Mux's spinner at least, so a
 * quick one does not flicker). Then Save answers as a feed row's menu does (`confirm`, the page's, which the
 * byline's Saved marker reads too): the trigger shows the bookmark for a moment, a polite status says what
 * changed, and the page's data reloads. A refusal, Save's or Block's, comes in a toast, since the menu has closed.
 * Edit opens the post's edit page. Delete asks in a dialog first, as a comment's does, and sends what the form
 * under the post sent before (intent delete); a refusal stays in the dialog, and once deleted, focus goes to the
 * tombstone's Restore. Nothing when the viewer has none of these; signed out, `actions` is null and Open at source is
 * all there can be.
 */
export function PostMenu({
  post,
  actions,
  withheld,
  confirm,
}: {
  post: PostView;
  actions: ContentActionProps | null;
  /** Deleted, or removed for this viewer: the trigger is then not named by the title the page withholds. */
  withheld: boolean;
  confirm: ReturnType<typeof useSaveConfirm>;
}) {
  const { t } = useTranslate();
  const router = useRouter();
  const toast = useToast();
  const hydrated = useHydrated();
  const report = useReportDialog();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const after = useRef<(() => void) | null>(null);
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<PostError>();
  const restoreNext = useRef(false);
  useEffect(() => {
    if (open || !after.current) return;
    const run = after.current;
    after.current = null;
    trigger.current?.focus({ preventScroll: true });
    run();
  }, [open]);
  // After a delete the page shows the tombstone, and the trigger may have gone with the menu's last item: its Restore takes focus.
  useEffect(() => {
    if (!restoreNext.current || asking) return;
    const restore = document.querySelector<HTMLElement>('.post-own button');
    if (!restore) return;
    restore.focus();
    restoreNext.current = false;
  }, [asking, post]);

  const source = sourceOf(post, withheld);
  const shown = actions ? postMenuActions(post, actions, withheld) : [];
  const own = shown.filter((action) => action === 'edit' || action === 'delete');
  const others = shown.filter((action) => action !== 'edit' && action !== 'delete');

  const remove = async () => {
    if (deleting || !actions) return;
    setDeleting(true);
    setDeleteError(undefined);
    const [refused] = await Promise.all([sendPostAction(actions.back, new URLSearchParams({ intent: 'delete' })), wait(MIN_PENDING_MS)]);
    if (refused) {
      setDeleteError(refused);
      setDeleting(false);
      return;
    }
    await router.invalidate();
    restoreNext.current = true;
    setDeleting(false);
    setAsking(false);
  };
  const dialog = asking && (
    <Dialog
      open
      onOpenChange={(next) => !next && !deleting && setAsking(false)}
      title={t('posts', 'delete.ask')}
      actions={
        <>
          <Button variant="neutral" onActivate={() => setAsking(false)} disabled={deleting}>
            {t('modlog', 'panel.cancel')}
          </Button>
          <Button variant="danger" onActivate={() => void remove()} pending={deleting} aria-busy={deleting || undefined}>
            {t('posts', 'delete.confirm')}
          </Button>
        </>
      }
    >
      <Text as="p">{t('posts', 'delete.askBody')}</Text>
      {deleteError && (
        <Notice tone="danger" role="alert">
          {t('posts', errorKey(deleteError))}
        </Notice>
      )}
    </Dialog>
  );
  if (!source && shown.length === 0) return dialog || null;

  /** An item's choice: run once the menu has closed and focus is back on the trigger (the effect above). */
  const choose = (action: () => Promise<void>) => {
    after.current = () => void action();
    setOpen(false);
  };
  /** One request at a time, busy for the minimum at least; what `work` hands back runs once the spinner has gone. */
  const send = async (work: () => Promise<(() => void) | void>) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    let then: (() => void) | void;
    try {
      [then] = await Promise.all([work(), wait(MIN_PENDING_MS)]);
    } finally {
      sending.current = false;
      setBusy(false);
    }
    then?.();
  };
  const failed = (message: string) => void toast.add(message, { variant: 'danger' });

  const saved = post.saved === true;
  const save = () => {
    confirm.clear();
    return send(async () => {
      const intent = saved ? 'unsave' : 'save';
      const outcome = await requestSave(intent, post.id);
      if (!outcome.ok) return failed(t('saves', failureKey(intent, outcome.reason)));
      // The mark first, so the byline's marker drops in as the reloaded data draws it.
      return () => {
        confirm.play(outcome.saved, t('saves', outcome.saved ? 'status.saved' : 'status.unsaved'));
        void router.invalidate();
      };
    });
  };
  const block = (author: string, back: string) =>
    send(async () => {
      const from = hereNow();
      let refused: string | undefined;
      try {
        const answer = await sendBlock({ intent: 'add', kind: 'person', target: author, back });
        if ('error' in answer) refused = answer.error;
        else await followBlock(router, answer.redirect, from);
      } catch {
        refused = 'network';
      }
      const message = refused === undefined ? null : blockError(refused, 'people', '');
      if (message) failed(t('blocks', message.key, message.params));
    });
  const pending = busy || report.pending;

  return (
    <>
      <Menu.Root className="post-menu" open={open} onOpenChange={setOpen}>
        <Menu.Trigger
          ref={trigger}
          iconOnly
          aria-label={withheld ? t('comments', 'action.more') : t('feeds', 'row.more', { title: post.title })}
          disabled={!hydrated}
          pending={pending}
          aria-busy={pending || undefined}
          className="pb-save-trigger"
          data-confirm={markConfirm(confirm.mark)}
        >
          <MoreTriggerIcon mark={confirm.mark ?? undefined} />
        </Menu.Trigger>
        <Menu.Popup placement="bottom-end">
          <Menu.List aria-label={t('feeds', 'row.list')}>
            {source && <PostSourceItem label={t('posts', 'action.source')} href={source} />}
            {shown.includes('save') && (
              <Menu.Item
                id="save"
                icon={<BookmarkIcon fill={saved ? 'currentColor' : 'none'} />}
                textValue={t('saves', saved ? 'action.saved' : 'action.save')}
                aria-label={saved ? `${t('saves', 'action.saved')}, ${t('saves', 'action.unsave')}` : undefined}
                disabled={busy}
                onAction={() => choose(save)}
              >
                {t('saves', saved ? 'action.saved' : 'action.save')}
              </Menu.Item>
            )}
            {actions && shown.includes('report') && (
              <Menu.Item
                id="report"
                icon={<FlagIcon />}
                textValue={t('reports', 'form.open')}
                onAction={() => choose(() => report.show(actions.target, actions.back))}
              >
                {t('reports', 'form.open')}
              </Menu.Item>
            )}
            {shown.includes('block') && others.length > 1 && <Menu.Separator />}
            {actions && shown.includes('block') && (
              <Menu.Item
                id="block"
                icon={<UserXIcon />}
                variant="danger"
                textValue={t('blocks', 'action.person')}
                disabled={busy}
                onAction={() => choose(() => block(actions.author.id, actions.back))}
              >
                {t('blocks', 'action.person')}
              </Menu.Item>
            )}
            {own.length > 0 && others.length > 0 && <Menu.Separator />}
            {own.includes('edit') && (
              <Menu.Item
                id="edit"
                icon={<PencilIcon />}
                textValue={t('posts', 'action.edit')}
                onAction={() => openInRouter(router, `/submit?edit=${post.id}`)}
              >
                {t('posts', 'action.edit')}
              </Menu.Item>
            )}
            {own.includes('delete') && (
              <Menu.Item
                id="delete"
                icon={<Trash2Icon />}
                variant="danger"
                textValue={t('posts', 'action.delete')}
                onAction={() =>
                  choose(async () => {
                    setDeleteError(undefined);
                    setAsking(true);
                  })
                }
              >
                {t('posts', 'action.delete')}
              </Menu.Item>
            )}
          </Menu.List>
        </Menu.Popup>
      </Menu.Root>
      <Text as="span" role="status" className="pb-sr">
        {confirm.said}
      </Text>
      {report.dialog}
      {dialog}
    </>
  );
}

/**
 * The same as plain forms and links, under the post, for a browser without scripts (Save's form comes back to
 * `saveBack`, the page as the reader has it), Open at source first, signed out too. The author's Edit and Delete are buttons too, after the others, as
 * in the menu: Delete posts at once, without the menu's question. Hidden whenever scripts run (post.css) and gone once the
 * page has hydrated, as the moderation forms are (modlog/-ui/mod-tools.tsx).
 */
export function PostMenuFallback({
  post,
  actions,
  withheld,
  crossPost,
  saveBack,
}: {
  post: PostView;
  actions: ContentActionProps | null;
  withheld: boolean;
  /** Where Cross-post leads, for whoever has it. */
  crossPost?: string | undefined;
  saveBack: string;
}) {
  const hydrated = useHydrated();
  const { t } = useTranslate();
  const source = sourceOf(post, withheld);
  const shown = actions ? postMenuActions(post, actions, withheld) : [];
  if (hydrated || (!source && shown.length === 0)) return null;
  return (
    <div className="post-menu-fallback">
      {source && (
        <ButtonLink href={source} rel="noopener noreferrer nofollow ugc" variant="neutral" size="sm">
          {t('posts', 'action.source')}
        </ButtonLink>
      )}
      {crossPost && (
        // Share's own needs scripts.
        <ButtonLink href={crossPost} variant="neutral" size="sm">
          {t('posts', 'share.cross')}
        </ButtonLink>
      )}
      {actions && (
        <>
          <PostSave post={post} withheld={withheld} back={saveBack} />
          <PostReport {...actions} />
          <PostBlock {...actions} />
        </>
      )}
      {shown.includes('edit') && (
        <ButtonLink href={`/submit?edit=${post.id}`} variant="neutral" size="sm">
          {t('posts', 'action.edit')}
        </ButtonLink>
      )}
      {actions && shown.includes('delete') && <ActionForm action={actions.back} intent="delete" label={t('posts', 'action.delete')} />}
    </div>
  );
}
