import type { PostView } from '@feddit-core/schema/views';
import type { FeedRowChoice } from '@feddit-core/ui/components/feed-row-actions';
import { useToast } from '@feddit-core/ui/components/toast';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { blockable } from '../../post/-ui/actions/menu-actions.ts';
import { MIN_PENDING_MS } from '../../post/-ui/follow-thread.tsx';
import { useReportDialog } from '../../report/-ui/report-control.tsx';
import { reportable } from '../../report/-ui/reportable.ts';
import { blockError } from '../../settings/blocks/-ui/errors.ts';
import { followBlock, hereNow, sendBlock } from '../../settings/blocks/-ui/block-form.tsx';

const root = getRouteApi('__root__');
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A feed row's Report and Block (FeedRowActions' `report` and `block`), as the post page's More menu has them
 * (post/-ui/post-menu.tsx): Report opens the same dialog (useReportDialog, the form page without it), and Block
 * posts the same request (sendBlock, then followBlock, so the feed reloads without the author's posts). Each shows
 * under the post page's rules, for a signed-in viewer only. The trigger is busy while the dialog's code loads or
 * the block is on its way (a second at least, so a quick one does not flicker), and a refusal comes in a toast,
 * since the menu has closed. Both come back to the feed as the reader has it. `dialog` goes beside the menu.
 */
export function useRowReportBlock(post: PostView): {
  report: FeedRowChoice | undefined;
  block: FeedRowChoice | undefined;
  busy: boolean;
  dialog: ReactNode;
} {
  const { t } = useTranslate();
  const router = useRouter();
  const toast = useToast();
  const viewer = root.useLoaderData().session?.actorId;
  const dialog = useReportDialog();
  const [blocking, setBlocking] = useState(false);
  const sending = useRef(false);

  // The slot rules read the viewer's id alone; a row knows no roles, which neither rule asks for.
  const slot = viewer && {
    author: post.author,
    viewer: { actorId: viewer, moderator: false, admin: false },
    removed: post.removed,
    deleted: post.deleted,
  };
  const block = async () => {
    if (sending.current) return;
    sending.current = true;
    setBlocking(true);
    const from = hereNow();
    let refused: string | undefined;
    try {
      const [answer] = await Promise.all([
        sendBlock({ intent: 'add', kind: 'person', target: post.author.id, back: from }),
        wait(MIN_PENDING_MS),
      ]);
      if ('error' in answer) refused = answer.error;
      else await followBlock(router, answer.redirect, from);
    } catch {
      refused = 'network';
    } finally {
      sending.current = false;
      setBlocking(false);
    }
    const message = refused === undefined ? null : blockError(refused, 'people', '');
    if (message) toast.add(t('blocks', message.key, message.params), { variant: 'danger' });
  };

  return {
    report:
      slot && reportable(slot)
        ? { label: t('reports', 'form.open'), run: () => void dialog.show({ kind: 'post', id: post.id }, hereNow()) }
        : undefined,
    block: slot && blockable(slot) ? { label: t('blocks', 'action.person'), run: () => void block() } : undefined,
    busy: blocking || dialog.pending,
    dialog: dialog.dialog,
  };
}

// shell.css's phone width, as post-row.css's Compact reads it (rail-info.tsx watches the same query).
const phoneQuery = '(max-width: 859.98px)';
const watchPhone = (onChange: () => void) => {
  const query = matchMedia(phoneQuery);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** Whether the window is a phone's, kept current; false on the server and while hydrating. */
export const usePhone = () =>
  useSyncExternalStore(
    watchPhone,
    () => matchMedia(phoneQuery).matches,
    () => false,
  );
