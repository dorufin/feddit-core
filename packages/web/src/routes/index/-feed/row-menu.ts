import type { FeedRowChoice } from '@feddit-core/ui/components/feed-row-actions';
import type { Density } from '@feddit-core/ui/components/post-row';
import { absoluteUrl, copyLink, shareLink } from '@feddit-core/ui/components/share-link.ts';
import { useToast } from '@feddit-core/ui/components/toast';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import type { ContentActionProps } from '../../-actions/props.ts';
import { blockable } from '../../post/-ui/actions/menu-actions.ts';
import { MIN_PENDING_MS } from '../../post/-ui/follow-thread.tsx';
import { useReportDialog } from '../../report/-ui/report-control.tsx';
import { reportable } from '../../report/-ui/reportable.ts';
import { blockError } from '../../settings/blocks/-ui/errors.ts';
import { followBlock, hereNow, sendBlock } from '../../settings/blocks/-ui/block-form.tsx';
import { tabOfKind } from '../../settings/blocks/-tabs.ts';

const root = getRouteApi('__root__');
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * What a menu's Report and Block are about: a post, a comment, or a person or community (the `target` and the `author`
 * both). `kind` is what Block blocks, the author as a person unless it says `community`.
 */
export type ReportSubject = Pick<ContentActionProps, 'author' | 'removed' | 'deleted'> & {
  target: { kind: 'post' | 'comment' | 'actor'; id: string };
  kind?: 'person' | 'community';
};

/**
 * Report and Block in a row's menu, a profile's or a community's (FeedRowActions' `report` and `block`), as the post page's More menu
 * has them (post/-ui/post-menu.tsx): Report opens the same dialog (useReportDialog, the form page without it), and Block
 * posts the same request (sendBlock, then followBlock, so the list reloads without the blocked one's posts). Each shows
 * under the post page's rules, for a signed-in viewer only. The trigger is busy while the dialog's code loads or
 * the block is on its way (a second at least, so a quick one does not flicker), and a refusal comes in a toast,
 * since the menu has closed. Both come back to `back`, or without it to the page as the reader has it. `dialog` goes
 * beside the menu.
 */
export function useReportBlock(
  { target, author, removed, deleted, kind = 'person' }: ReportSubject,
  back?: string,
): {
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
  const slot = viewer && { author, viewer: { actorId: viewer, moderator: false, admin: false }, removed, deleted };
  const block = async () => {
    if (sending.current) return;
    sending.current = true;
    setBlocking(true);
    const from = hereNow();
    let refused: string | undefined;
    try {
      const [answer] = await Promise.all([sendBlock({ intent: 'add', kind, target: author.id, back: back ?? from }), wait(MIN_PENDING_MS)]);
      if ('error' in answer) refused = answer.error;
      else await followBlock(router, answer.redirect, from);
    } catch {
      refused = 'network';
    } finally {
      sending.current = false;
      setBlocking(false);
    }
    const message = refused === undefined ? null : blockError(refused, tabOfKind[kind], '');
    if (message) toast.add(t('blocks', message.key, message.params), { variant: 'danger' });
  };

  return {
    report:
      slot && reportable(slot) ? { label: t('reports', 'form.open'), run: () => void dialog.show(target, back ?? hereNow()) } : undefined,
    // A content's author is only ever blocked as a person (`blockable`); a community's own page says so by its kind.
    block:
      slot && (kind === 'community' || blockable(slot)) ? { label: t('blocks', `action.${kind}`), run: () => void block() } : undefined,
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

/**
 * A row's Copy link and Share (the system's share sheet where there is one, else the link is copied) for the page at
 * `path`. `status` says what they did for five seconds, politely beside the menu. `shareInMenu`: Compact on a phone
 * draws no Share in the row (post-row.css), so it is in the menu, after Copy link.
 */
export function useRowShare(path: string, title: string, density: Density) {
  const { t } = useTranslate();
  const [status, setStatus] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const phone = usePhone();
  const say = (message: string) => {
    clearTimeout(timer.current);
    setStatus(message);
    timer.current = setTimeout(() => setStatus(''), 5000);
  };
  const copy = async () => say(t('feeds', (await copyLink(absoluteUrl(path))) === 'copied' ? 'row.copied' : 'row.copyFailed'));
  const share = async () => {
    const result = await shareLink(absoluteUrl(path), title);
    if (result === 'copied') say(t('feeds', 'row.copied'));
    else if (result === 'failed') say(t('feeds', 'row.copyFailed'));
  };
  return { status, copy: () => void copy(), share: () => void share(), shareInMenu: phone && density === 'compact' };
}
