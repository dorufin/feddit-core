import { CommentBox, type DraftLimit } from '@feddit-core/ui/components/comment-box';
import type { ThreadReply } from '@feddit-core/ui/components/comment-thread';
import { actorName } from '@feddit-core/ui/components/names.ts';
import { Link } from '@feddit-core/ui/components/link';
import { useToast } from '@feddit-core/ui/components/toast';
import { bringTo } from '@feddit-core/ui/motion/mark.ts';
import type { CommentView } from '@feddit-core/schema/views';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslate } from '../../../../../i18n/use-translate.ts';
import { useMarkdownHelp } from '../../../../../shell/markdown-help.ts';
import { commentPath } from '../../../../../shell/paths.ts';
import { held } from '../../../-ui/held.ts';
import { replyTargetName } from '../../../-withheld.ts';
import type { ThreadData } from '../-thread.ts';
import { errorKey, type CommentError } from './errors.ts';
import { sendComment } from './send.ts';
import { rowOf, type useWriting } from './writing.ts';

// Replying to a comment, in a box under it (CommentBox). What is written is kept for as long as the page is open, for each
// comment by itself: Cancel, a reply or an edit elsewhere, a fold and another sort all leave it, and the comment's Reply then
// says "Continue reply". Without scripts Reply leads to ?reply=<id>, the page with the box open, a plain form.

const actionsOf = (id: string) => rowOf(id)?.querySelector(':scope > .pb-comment__main > .pb-comment__actions');

/** All of `row`'s own part (its author line, text and actions) is clear of the frame's bars. */
function inSight(row: HTMLElement): boolean {
  const root = getComputedStyle(document.documentElement);
  const foot = window.innerHeight - (parseFloat(root.scrollPaddingBlockEnd) || 0);
  const { top, bottom } = row.getBoundingClientRect();
  return top >= (parseFloat(root.scrollPaddingBlockStart) || 0) && bottom <= foot;
}

export function useReplies({
  data,
  here,
  writing,
  limit,
  onPosted,
}: {
  data: ThreadData;
  /** This page's path, for Cancel without scripts. */
  here: string;
  writing: ReturnType<typeof useWriting>;
  limit: DraftLimit;
  /** The reply is in: `id` is its comment's, which the reloaded data will hold. */
  onPosted: (id: string | null) => void;
}) {
  const { t } = useTranslate();
  const router = useRouter();
  const toast = useToast();
  const markdown = useMarkdownHelp();
  const { postId } = data;
  const focusId = data.focus?.id ?? null;
  const texts = useRef(new Map<string, string>());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ id: string; code: CommentError }>();
  /** The reply just posted, until the page has drawn it or turns out not to; `from` is the data without it. */
  const [landing, setLanding] = useState<{ id: string; parent: string; from: ThreadData; focus: boolean } | null>(null);

  /** Takes the reader to the reply they posted, or tells them where it is when this page does not show it. */
  const land = ({ id, parent, focus }: { id: string; parent: string; focus: boolean }) => {
    const row = rowOf(id);
    if (!row) {
      if (focus) actionsOf(parent)?.querySelector<HTMLElement>('.pb-comment__reply')?.focus({ preventScroll: true });
      toast.add(
        <>
          {t('comments', 'reply.posted')} <Link href={commentPath(postId, id)}>{t('notifications', 'reply.view')}</Link>
        </>,
        { variant: 'success', duration: 10_000 },
      );
    } else if (focus) {
      if (!inSight(row)) bringTo(row);
      row.querySelector<HTMLElement>('.pb-comment__menu')?.focus({ preventScroll: true });
    }
  };
  // The view of another sort or page is fetched after the reload, so the reply can come in later.
  useEffect(() => {
    if (!landing || data === landing.from) return;
    setLanding(null);
    land(landing);
    // Once, for the first data that can hold it.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [landing, data]);

  async function send(parent: string, body: string) {
    setPending(true);
    writing.hold(true);
    setError(undefined);
    const answer = await held(
      sendComment(`/post/${postId}/comments`, { intent: 'reply', parent, body, ...(focusId && { focus: focusId }) }),
    );
    if ('error' in answer) {
      setError({ id: parent, code: answer.error });
    } else {
      texts.current.delete(parent);
      onPosted(answer.id);
      await router.invalidate();
    }
    setPending(false);
    writing.hold(false);
    if ('error' in answer) return;
    // A reader who has gone on elsewhere meanwhile keeps their place.
    const on = document.activeElement;
    const focus = on === document.body || on?.closest('.pb-comment-box') != null;
    writing.done(() => {
      if (!answer.id) return;
      const posted = { id: answer.id, parent, focus };
      if (rowOf(answer.id)) land(posted);
      else setLanding({ ...posted, from: data });
    });
  }
  // The box's callbacks call the latest of these, so typing and a reload keep its identity.
  const actions = useRef({ send, cancel: () => undefined as void });
  actions.current = {
    send,
    cancel: () => {
      const id = writing.now?.id;
      setError(undefined);
      void writing.close(() => id && actionsOf(id)?.querySelector<HTMLElement>('.pb-comment__reply')?.focus({ preventScroll: true }));
    },
  };

  const answered = writing.now?.kind === 'reply' ? data.comments.find(({ id }) => id === writing.now?.id) : undefined;
  const id = answered?.id ?? null;
  // By the name its row shows; a comment that has gone meanwhile, by what its row says instead.
  const name =
    answered &&
    replyTargetName(answered, { removed: t('ui', 'thread.removed'), deleted: t('ui', 'thread.deleted') }, () => actorName(answered.author));
  const refusal = error && error.id === id ? t('comments', errorKey(error.code)) : undefined;
  const cancelHref = `${here}?${new URLSearchParams({ sort: data.sort, ...(data.after && { after: data.after }) })}#comment-${id}`;
  const replying = useMemo<ThreadReply>(
    () => ({
      id,
      kept: new Set([...texts.current].flatMap(([each, text]) => (text.trim() === '' ? [] : [each]))),
      box: id !== null && name !== undefined && (
        <CommentBox
          key={id}
          label={t('comments', 'reply.to', { name })}
          placeholder={t('comments', 'reply.to', { name })}
          text={() => texts.current.get(id) ?? ''}
          onText={(text) => texts.current.set(id, text)}
          markdown={markdown}
          submit={t('ui', 'reply.submit')}
          cancel={t('ui', 'reply.cancel')}
          onSend={(body) => void actions.current.send(id, body)}
          onCancel={() => actions.current.cancel()}
          action={`/post/${postId}/comments?${new URLSearchParams({ intent: 'reply', parent: id, ...(focusId && { focus: focusId }) })}`}
          cancelHref={cancelHref}
          pending={pending}
          error={refusal}
          limit={limit}
        />
      ),
    }),
    // What is kept changes as a box closes; the words are the locale's.
    // oxlint-disable-next-line react/exhaustive-deps
    [writing.now, id, name, pending, refusal, postId, focusId, cancelHref],
  );

  return {
    replying,
    open: useCallback(
      (comment: CommentView) => writing.open({ kind: 'reply', id: comment.id }),
      // It reads the latest of what it needs.
      // oxlint-disable-next-line react/exhaustive-deps
      [],
    ),
  };
}
