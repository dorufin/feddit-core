import type { PostView } from '@feddit-core/schema/views';
import { MoreTriggerIcon } from '@feddit-core/ui/components/feed-row-actions';
import { BookmarkIcon, FlagIcon, UserXIcon } from '@feddit-core/ui/components/icons';
import { Menu } from '@feddit-core/ui/components/menu';
import { markConfirm, type useSaveConfirm } from '@feddit-core/ui/components/save-confirm.ts';
import { Text } from '@feddit-core/ui/components/text';
import { useToast } from '@feddit-core/ui/components/toast';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import type { ContentActionProps } from '../../-actions/props.ts';
import { useReportDialog } from '../../report/-ui/report-control.tsx';
import { failureKey, requestSave } from '../../saved/-ui/save-request.ts';
import { blockError } from '../../settings/blocks/-ui/errors.ts';
import { followBlock, hereNow, sendBlock } from '../../settings/blocks/-ui/block-form.tsx';
import { PostBlock } from './actions/block.tsx';
import { postMenuActions } from './actions/menu-actions.ts';
import { PostReport } from './actions/report.tsx';
import { PostSave } from './actions/save.tsx';
import { MIN_PENDING_MS } from './follow-thread.tsx';

// A post's More menu at the end of its view header: Save (Saved once saved), Report and Block, for a signed-in
// viewer, each as its form below the post does without scripts. The menu needs scripts, so the trigger is hidden
// without them (post.css) and disabled until the page has hydrated; the forms stand in for it (PostMenuFallback),
// hidden whenever scripts run, so nothing moves as the page hydrates.

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function Choice({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <span className="pb-feed-menu__choice">
      {icon}
      <span className="pb-feed-menu__choice-label">{label}</span>
    </span>
  );
}

/**
 * The ⋯ trigger and its menu. Choosing an item closes the menu, gives focus back to the trigger, and only then
 * runs the item, so Report's dialog gives focus back to the trigger too (as a comment's menu does). Save and Block
 * post as their forms do: the trigger is busy until the answer is in (a second of Mux's spinner at least, so a
 * quick one does not flicker). Then Save answers as a feed row's menu does (`confirm`, the page's, which the
 * byline's Saved marker reads too): the trigger shows the bookmark for a moment, a polite status says what
 * changed, and the page's data reloads. A refusal, Save's or Block's, comes in a toast, since the menu has closed.
 * Nothing when the viewer has none of the three.
 */
export function PostMenu({
  post,
  actions,
  withheld,
  confirm,
}: {
  post: PostView;
  actions: ContentActionProps;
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
  useEffect(() => {
    if (open || !after.current) return;
    const run = after.current;
    after.current = null;
    trigger.current?.focus({ preventScroll: true });
    run();
  }, [open]);

  const shown = postMenuActions(post, actions, withheld);
  if (shown.length === 0) return null;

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
  const block = () =>
    send(async () => {
      const from = hereNow();
      let refused: string | undefined;
      try {
        const answer = await sendBlock({ intent: 'add', kind: 'person', target: actions.author.id, back: actions.back });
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
            {shown.includes('save') && (
              <Menu.Item
                id="save"
                textValue={t('saves', saved ? 'action.saved' : 'action.save')}
                aria-label={saved ? `${t('saves', 'action.saved')}, ${t('saves', 'action.unsave')}` : undefined}
                disabled={busy}
                onAction={() => choose(save)}
              >
                <Choice
                  icon={<BookmarkIcon className="pb-feed-menu__choice-icon" fill={saved ? 'currentColor' : 'none'} />}
                  label={t('saves', saved ? 'action.saved' : 'action.save')}
                />
              </Menu.Item>
            )}
            {shown.includes('report') && (
              <Menu.Item
                id="report"
                textValue={t('reports', 'form.open')}
                onAction={() => choose(() => report.show(actions.target, actions.back))}
              >
                <Choice icon={<FlagIcon className="pb-feed-menu__choice-icon" />} label={t('reports', 'form.open')} />
              </Menu.Item>
            )}
            {shown.includes('block') && (
              <Menu.Item id="block" textValue={t('blocks', 'action.person')} disabled={busy} onAction={() => choose(block)}>
                <Choice icon={<UserXIcon className="pb-feed-menu__choice-icon" />} label={t('blocks', 'action.person')} />
              </Menu.Item>
            )}
          </Menu.List>
        </Menu.Popup>
      </Menu.Root>
      <Text as="span" role="status" className="pb-sr">
        {confirm.said}
      </Text>
      {report.dialog}
    </>
  );
}

/**
 * The same three as plain forms and a link, under the post, for a browser without scripts (Save's form comes
 * back to `saveBack`, the page as the reader has it). Hidden whenever scripts run (post.css) and gone once the
 * page has hydrated, as the moderation forms are (modlog/-ui/mod-tools.tsx).
 */
export function PostMenuFallback({
  post,
  actions,
  withheld,
  saveBack,
}: {
  post: PostView;
  actions: ContentActionProps;
  withheld: boolean;
  saveBack: string;
}) {
  const hydrated = useHydrated();
  if (hydrated || postMenuActions(post, actions, withheld).length === 0) return null;
  return (
    <div className="post-menu-fallback">
      <PostSave post={post} withheld={withheld} back={saveBack} />
      <PostReport {...actions} />
      <PostBlock {...actions} />
    </div>
  );
}
