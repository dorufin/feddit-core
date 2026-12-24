import type { ReportBlock } from '@feddit-core/ui/components/feed-row-actions';
import type { Density, RowShare } from '@feddit-core/ui/components/post-row';
import { absoluteUrl, copyLink, shareLink, type ShareOutcome } from '@feddit-core/ui/components/share-link.ts';
import { useToast } from '@feddit-core/ui/components/toast';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useRef, useState, useSyncExternalStore } from 'react';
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
 * Report and Block in a row's menu, a profile's or a community's (FeedRowActions' `report` and `block`) and a thread's
 * one menu (CommentThread's `reportBlock`), as the post page's More menu
 * has them (post/-ui/post-menu.tsx): Report opens the same dialog (useReportDialog, the form page without it), and Block
 * posts the same request (sendBlock, then followBlock, so the list reloads without the blocked one's posts). Each shows
 * under the post page's rules, for a signed-in viewer only. The trigger is `busy` while the dialog's code loads or
 * the block is on its way (a second at least, so a quick one does not flicker), and a refusal comes in a toast,
 * since the menu has closed. `choicesOf` gives the two for one subject; both come back to `back`, read as one is
 * chosen: the page as the reader has it, unless the caller says otherwise. `dialog` goes beside the menu.
 */
export function useReportBlockChoices() {
  const { t } = useTranslate();
  const router = useRouter();
  const toast = useToast();
  const viewer = root.useLoaderData().session?.actorId;
  const dialog = useReportDialog();
  const [blocking, setBlocking] = useState(false);
  const sending = useRef(false);

  const block = async (kind: 'person' | 'community', target: string, back: string) => {
    if (sending.current) return;
    sending.current = true;
    setBlocking(true);
    const from = hereNow();
    let refused: string | undefined;
    try {
      const [answer] = await Promise.all([sendBlock({ intent: 'add', kind, target, back }), wait(MIN_PENDING_MS)]);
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

  const choicesOf = ({ target, author, removed, deleted, kind = 'person' }: ReportSubject, back = hereNow): ReportBlock => {
    if (!viewer) return {};
    // The slot rules read the viewer's id alone; a row knows no roles, which neither rule asks for.
    const slot = { author, viewer: { actorId: viewer, moderator: false, admin: false }, removed, deleted };
    return {
      report: reportable(slot) ? { label: t('reports', 'form.open'), run: () => void dialog.show(target, back()) } : undefined,
      // A content's author is only ever blocked as a person (`blockable`); a community's own page says so by its kind.
      block:
        kind === 'community' || blockable(slot)
          ? { label: t('blocks', `action.${kind}`), run: () => void block(kind, author.id, back()) }
          : undefined,
    };
  };
  return { choicesOf, busy: blocking || dialog.pending, dialog: dialog.dialog };
}

/** The two for a menu with one subject. Both come back to `back`, or without it to the page as the reader has it. */
export function useReportBlock(subject: ReportSubject, back?: string) {
  const { choicesOf, busy, dialog } = useReportBlockChoices();
  const { report, block } = choicesOf(subject, back === undefined ? hereNow : () => back);
  return { report, block, busy, dialog };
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
 * A row's Share menu for the page at `path`, a post's or (`comment`) a comment's under the post `title`: copy its link,
 * hand it to the browser's share sheet, or go to Create post filled in from it (`crossPost`, its address). What they did is said in a toast: the link copied, or that it could not be.
 * Compact on a phone draws no Share in the row (post-row.css), so its More menu has the same two: `more` is for
 * FeedRowActions, hidden there wherever the row has the button.
 */
export function useRowShare(
  path: string,
  title: string,
  density: Density,
  { comment = false, crossPost }: { comment?: boolean; crossPost?: string | undefined } = {},
) {
  const { t } = useTranslate();
  const toast = useToast();
  const phone = usePhone();
  const tell = (result: ShareOutcome) => {
    if (result === 'copied') toast.add(t('feeds', 'row.copied'), { variant: 'success' });
    else if (result === 'failed') toast.add(t('feeds', 'row.copyFailed'), { variant: 'danger' });
  };
  const copy = async () => tell(await copyLink(absoluteUrl(path)));
  const via = async () => tell(await shareLink(absoluteUrl(path), title));
  const share: RowShare = {
    name: comment ? t('profiles', 'comment.share', { title }) : t('posts', 'share.menu', { title }),
    copy: { label: comment ? t('comments', 'share.copy') : t('posts', 'share.copy'), run: () => void copy() },
    ...(crossPost && { cross: { label: t('posts', 'share.cross'), href: crossPost } }),
    via: { label: t('posts', 'share.via'), run: () => void via() },
  };
  return { share, more: { link: density === 'compact' ? share : undefined, linkHidden: !phone } };
}
