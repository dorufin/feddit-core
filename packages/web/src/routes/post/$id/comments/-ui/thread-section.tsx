import { commentMaxLength } from '@feddit-core/core/comments/input';
import { threadDisplayDepth } from '@feddit-core/core/comments/limits';
import { parseSort, type ThreadSort } from '@feddit-core/core/comments/sort';
import { sorts } from '@feddit-core/core/feeds/input';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { pageFold, setFold } from '@feddit-core/ui/components/comment-folds.ts';
import { CommentThread, type CommentTreeLabels } from '@feddit-core/ui/components/comment-thread';
import type { Vote } from '@feddit-core/ui/components/vote-control';
import { Handle, neutraliseBidi } from '@feddit-core/ui/components/handle';
import { CommentsIcon, LockIcon } from '@feddit-core/ui/components/icons';
import { Link } from '@feddit-core/ui/components/link';
import { LinkedDisclosure } from '@feddit-core/ui/components/linked-disclosure';
import { Notice } from '@feddit-core/ui/components/notice';
import { Pager } from '@feddit-core/ui/components/pager';
import { ReplyBar, ReplyNotice } from '@feddit-core/ui/components/reply-bar';
import { absoluteUrl } from '@feddit-core/ui/components/share-link.ts';
import { Text } from '@feddit-core/ui/components/text';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { bringTo } from '@feddit-core/ui/motion/mark.ts';
import type { CommentView } from '@feddit-core/schema/views';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { type } from 'arktype';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { translatePlural } from '../../../../../i18n/translate.ts';
import { useTranslate } from '../../../../../i18n/use-translate.ts';
import composerCss from '@feddit-core/ui/composer/composer.css?url';
import { useCommentThreadLabels, useReplyBarLabels } from '../../../../../shell/labels.ts';
import { useMarkdownHelp } from '../../../../../shell/markdown-help.ts';
import { commentPath, postPath, userPath } from '../../../../../shell/paths.ts';
import { SortLinks, SortSwitch, type ListSort } from '../../../../../shell/sort-switch.tsx';
import { NoComments } from '../../../../-cross-posts/no-comments.tsx';
import type { Discussions } from '../../../../-cross-posts/discussions.ts';
import { rich } from '../../../../modlog/-ui/rich.tsx';
import { loadThreadFn } from '../-thread-fn.ts';
import { CommentBlock } from './actions/block.tsx';
import { CommentModerate } from './actions/moderate.tsx';
import { CommentReport } from './actions/report.tsx';
import type { ContentActionProps } from '../../../../-actions/props.ts';
import { useReportBlockChoices } from '../../../../index/-feed/row-menu.ts';
import { hereNow } from '../../../../settings/blocks/-ui/block-form.tsx';
import type { ThreadData } from '../-thread.ts';
import { shownLongEnough } from '../../../-ui/held.ts';
import { replyTargetName } from '../../../-withheld.ts';
import commentsCss from './comments.css?url';
import { asCommentError, errorKey, type CommentError } from './errors.ts';
import { NewSince } from './new-since.tsx';
import { ownHref, useOwnComments } from './own.tsx';
import { useReplies } from './replies.tsx';
import { useRowMod } from './row-mod.tsx';
import { sendComment } from './send.ts';
import { voteOnComment } from './vote.ts';
import { useWriting } from './writing.ts';

// The thread under a post, and the whole of a permalink page (Commons' Comments.tsx): the heading
// with the sort choice, the comment tree (CommentThread, with Copy link, Share, Report and Block in its menu, then the
// viewer's own Edit and Delete or a moderator's tools, row-mod.tsx; Reply opens a box under the comment, replies.tsx), and
// the docked reply bar for the post (on a comment's own page, for that comment), or where it would be, why there is none. It draws the data it was given. A
// sort or a page (?after=) other than the one the page was loaded with is fetched once the page
// has hydrated; before that (and without JavaScript) the sort choice is a plain GET form, the
// pages are plain links, and the server renders the sort and page the document asks for. A
// reply is a plain form post too, to /post/<id>/comments. "Removed by moderators" is a
// LinkedDisclosure: without JavaScript it is a link to this page with ?removed=1, which the
// server renders open. The viewer's own comments have Edit and Delete in their menu, and Restore
// once deleted (own.tsx); ?edit=, ?delete= and ?reply= open them without JavaScript.

const Search = type({
  'sort?': 'unknown',
  'after?': 'unknown',
  'commentError?': 'unknown',
  'removed?': 'unknown',
  'edit?': 'unknown',
  'delete?': 'unknown',
  'reply?': 'unknown',
});

/** Plain text for the reply bar from a comment's rendered HTML; only displayed, and React escapes it. */
function excerptOf(html: string | null): string {
  const text = (html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39);/g, (_match, name: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[name] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

const authorHref = (comment: CommentView) => userPath(comment.author);

/** The tree's labels: the ui catalogue's, with the Commons tree's own words from this area's. */
export function useTreeLabels(): CommentTreeLabels {
  const { t, locale } = useTranslate();
  const fresh: CommentTreeLabels = {
    ...useCommentThreadLabels(),
    reply: t('comments', 'action.reply'),
    share: t('comments', 'share.share'),
    more: t('comments', 'action.more'),
    menu: t('comments', 'action.menu'),
    copyLink: t('comments', 'share.copy'),
    linkCopied: t('feeds', 'row.copied'),
    copyFailed: t('comments', 'share.failed'),
    inReplyTo: t('comments', 'inReplyTo'),
    continueReply: t('comments', 'reply.continue'),
    isNew: t('visits', 'marker'),
    deletedMine: t('ui', 'thread.deletedMine'),
    removalReason: (reason) => `${t('modlog', 'panel.reason')}: ${reason ?? t('comments', 'removed.noReason')}`,
  };
  // The rows are memoised and the labels a fresh object each render, but they depend on the locale
  // alone, so one object per locale lets a row skip re-rendering when the section does.
  // oxlint-disable-next-line react/exhaustive-deps
  return useMemo(() => fresh, [locale]);
}

/** A comment the reader sees the author and text of, as the thread offers Reply on (comment-thread.tsx). */
const takesReply = (comment: CommentView) => !comment.removed && !comment.deleted && comment.blocked !== true;

const vote = (comment: CommentView, value: Vote) => voteOnComment(comment.id, value);

/**
 * `heading` names the thread ("11 comments" on the post page); the permalink page keeps the catalogue's
 * "Comments", and puts its `focusActions` (Mod tools, where the aside gives way) in the action row of the
 * comment it starts from, after the slots. `elsewhere`, where the post's link is discussed besides, is
 * named under "No comments yet".
 */
export function ThreadSection({
  data: loaded,
  heading,
  focusActions,
  elsewhere,
}: {
  data: ThreadData;
  heading?: string;
  focusActions?: ReactNode;
  elsewhere?: { id: string; found: Discussions } | undefined;
}) {
  const { t, locale } = useTranslate();
  const router = useRouter();
  const raw = useRouterState({ select: (state) => state.location.search });
  const search = Search(raw);
  const wanted = parseSort(search instanceof type.errors ? undefined : search.sort);
  const wantedAfter = search instanceof type.errors || typeof search.after !== 'string' ? null : search.after;
  const urlError = asCommentError(search instanceof type.errors ? undefined : search.commentError);
  // The router reads ?removed=1 as the number 1.
  const removedOpen = !(search instanceof type.errors) && (search.removed === 1 || search.removed === '1');
  // The comment whose field (?edit=, ?reply=) or question (?delete=) is open as the page loads, without JavaScript.
  const opened = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);
  const [openedEdit, openedDelete, openedReply] =
    search instanceof type.errors ? [null, null, null] : [opened(search.edit), opened(search.delete), opened(search.reply)];

  // The sort and page the page was loaded with are the data; any other is fetched, and shown until then as before.
  // `loaded` is a dependency: a reply invalidates the router, and the fresh load must fetch the other view again.
  const [fetched, setFetched] = useState<ThreadData | null>(null);
  const current = loaded.sort === wanted && loaded.after === wantedAfter;
  useEffect(() => {
    if (current) return;
    let live = true;
    loadThreadFn({
      data: {
        postId: loaded.postId,
        sort: wanted,
        ...(wantedAfter && { after: wantedAfter }),
        ...(loaded.focus && { rootId: loaded.focus.id }),
      },
    }).then(
      (next) => live && next && setFetched(next),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [current, loaded, wanted, wantedAfter]);
  // A fetch is drawn only for the view it was made for, so one left from another view (back on the loaded one, or on a third) never shows.
  const fetchedHere = fetched?.sort === wanted && fetched.after === wantedAfter ? fetched : null;
  const data = current ? loaded : (fetchedHere ?? loaded);
  const now = useMemo(() => new Date(data.now), [data.now]);
  // The address of a page of this thread: the post's or the permalink's, in this sort.
  const here = data.focus ? commentPath(data.postId, data.focus.id) : postPath(data.postId);
  const pageHref = (cursor: string | null) =>
    `${here}?${new URLSearchParams({ sort: data.sort, ...(cursor && { after: cursor }) })}#comments`;
  // This page with the removed comments listed open (for a browser without JavaScript).
  const removedHref = `${here}?${new URLSearchParams({ sort: data.sort, ...(data.after ? { after: data.after } : {}), removed: '1' })}#th-removed`;

  const labels = useTreeLabels();
  const replyLabels = useReplyBarLabels();
  const markdownHelp = useMarkdownHelp();
  // The docked bar answers the post, and on a permalink page the comment it starts from until the reader chooses the post.
  const [toPost, setToPost] = useState(false);
  const targetId = toPost ? null : (loaded.focus?.id ?? null);
  const target = data.comments.find((comment) => comment.id === targetId);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<CommentError>();
  // "Reply posted.", read out politely once a reply is in: the field stays focused, and the comment lands in the tree.
  const [posted, setPosted] = useState('');
  const postedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(postedTimer.current), []);
  // The reply just posted, which comes into the tree once the reloaded data draws it.
  const [arrivingId, setArrivingId] = useState<string | null>(null);

  const tellPosted = () => {
    clearTimeout(postedTimer.current);
    setPosted(t('comments', 'reply.posted'));
    postedTimer.current = setTimeout(() => setPosted(''), 4000);
  };

  async function reply(body: string) {
    setPending(true);
    setError(undefined);
    const shown = shownLongEnough();
    try {
      const answer = await sendComment(`/post/${data.postId}/comments`, {
        intent: 'reply',
        parent: targetId ?? '',
        body,
        ...(data.focus && { focus: data.focus.id }),
      });
      if ('error' in answer) {
        await shown;
        setError(answer.error);
        // The reply bar keeps what was typed when this rejects.
        throw new Error(answer.error);
      }
      setArrivingId(answer.id);
      // The comment comes in at once; the bar closes once its spinner has shown for long enough.
      await Promise.all([router.invalidate(), shown]);
      setToPost(false);
      tellPosted();
    } finally {
      setPending(false);
    }
  }

  // What the thread calls while it renders keeps its identity until the data changes, so the rows' memo holds.
  const { actions, postId } = data;
  const focusId = data.focus?.id ?? null;
  // What one comment row's action slots get; forms posted from them come back to this comment. A tombstone
  // shows nothing of its author, so it has them only for those who moderate here (who can restore it).
  const propsOf = useCallback(
    (comment: CommentView): ContentActionProps | null =>
      actions && (!(comment.removed || comment.deleted) || actions.viewer.moderator || actions.viewer.admin)
        ? {
            target: { kind: 'comment', id: comment.id },
            author: comment.author,
            community: actions.community,
            removed: comment.removed,
            deleted: comment.deleted,
            viewer: actions.viewer,
            back: `${focusId ? commentPath(postId, focusId) : postPath(postId)}#comment-${comment.id}`,
          }
        : null,
    [actions, focusId, postId],
  );
  const limit = {
    max: commentMaxLength,
    over: (count: number) =>
      translatePlural(locale, 'comments', 'reply.tooLong', count, { max: new Intl.NumberFormat(locale).format(commentMaxLength) }),
  };
  const canReply = data.reply === 'yes';
  const writing = useWriting(
    openedEdit !== null
      ? { kind: 'edit', id: openedEdit }
      : canReply && data.comments.some((comment) => comment.id === openedReply && takesReply(comment))
        ? { kind: 'reply', id: openedReply! }
        : null,
  );
  const own = useOwnComments({ data, here, asked: openedDelete, writing });
  const replies = useReplies({
    data,
    here,
    writing,
    limit,
    onPosted: (id) => {
      setArrivingId(id);
      tellPosted();
    },
  });
  const { rowActions, sectionOf: ownSection } = own;
  const hydrated = useHydrated();
  const renderActions = useMemo(
    () =>
      actions &&
      ((comment: CommentView) => {
        const props = propsOf(comment);
        return (
          <>
            {/* Without scripts Reply cannot open its box: a link to this page with it open. */}
            {!hydrated && canReply && takesReply(comment) && (
              <span className="th-row-fallback">
                <ButtonLink href={ownHref(here, data, { reply: comment.id }, comment.id)} variant="ghost" size="xs">
                  <CommentsIcon />
                  {t('comments', 'action.reply')}
                </ButtonLink>
              </span>
            )}
            {rowActions(comment)}
            {props && (
              <>
                {/* Without scripts the menu cannot open: Report and Block in place, hidden while scripts run and gone once hydrated. */}
                {!hydrated && (
                  <div className="th-row-fallback">
                    <CommentReport {...props} />
                    <CommentBlock {...props} />
                  </div>
                )}
                {comment.id === focusId && focusActions}
                <CommentModerate {...props} />
              </>
            )}
          </>
        );
      }),
    // The words are the locale's, and the address changes with the data.
    // oxlint-disable-next-line react/exhaustive-deps
    [actions, propsOf, focusId, focusActions, rowActions, hydrated, canReply, data, locale],
  );
  // Report and Block in the menu, for the whole thread at once, and the comment they were last chosen on. Both come back
  // to this page as the reader has it, at the comment. The rows call this while they render, so it calls the latest
  // `choicesOf` and keeps its identity.
  const { choicesOf, busy, dialog: reportDialog } = useReportBlockChoices();
  const [acting, setActing] = useState<string | null>(null);
  const latestChoices = useRef(choicesOf);
  latestChoices.current = choicesOf;
  const reportBlock = useCallback(
    (comment: CommentView) => {
      const props = propsOf(comment);
      if (!props) return {};
      const { report, block } = latestChoices.current(props, () => `${hereNow()}#comment-${comment.id}`);
      const from = (choice: typeof report) =>
        choice && {
          ...choice,
          run: () => {
            setActing(comment.id);
            choice.run();
          },
        };
      return { report: from(report), block: from(block) };
    },
    // The words are the locale's.
    // oxlint-disable-next-line react/exhaustive-deps
    [propsOf, locale],
  );
  // The menu's sections: the viewer's own Edit and Delete under "Your comment", then a moderator's tools (which the
  // comment a permalink page starts from has in the page's aside instead).
  const mod = useRowMod();
  const { sectionsOf: modSections } = mod;
  const moderates = actions !== null && (actions.viewer.moderator || actions.viewer.admin);
  const moreItems = useMemo(
    () =>
      actions
        ? (comment: CommentView) => {
            const props = moderates && comment.id !== focusId ? propsOf(comment) : null;
            return [ownSection(comment), ...(props ? modSections(props) : [])].filter((section) => section !== null);
          }
        : undefined,
    [actions, moderates, focusId, propsOf, ownSection, modSections],
  );
  const modTarget = mod.target === null ? undefined : data.comments.find((comment) => comment.id === mod.target);
  // The comment a permalink starts from pages its own replies, below.
  const continueHref = useCallback(
    (comment: CommentView) => (comment.id === focusId ? null : commentPath(postId, comment.id)),
    [focusId, postId],
  );

  // A comment's own address, for Copy link and Share, built when one is pressed (the page's origin).
  const linkOf = useCallback((comment: CommentView) => absoluteUrl(commentPath(postId, comment.id)), [postId]);

  // Back to the comment the docked bar answers, opened first.
  const viewTarget = () => {
    if (!focusId) return;
    flushSync(() => setFold(pageFold(focusId), false));
    const row = document.getElementById(`comment-${focusId}`);
    if (row) bringTo(row);
  };

  // The menu a list of posts has, its sorts in the same order.
  const sorting: ListSort<ThreadSort> = { sorts, sort: wanted, href: (sort) => `${here}?sort=${sort}#comments` };

  // Nothing to count or sort: the empty state stands alone, as the section's heading.
  const none = data.comments.length === 0 && !data.after;

  return (
    <section
      id="comments"
      className="th-thread"
      data-slot="thread"
      {...(none ? { 'aria-label': t('comments', 'heading') } : { 'aria-labelledby': 'comments-heading' })}
    >
      {/* Without precedence, React leaves the link where it is. A precedence link would hold this part of the page back until a script reveals it. */}
      <link rel="stylesheet" href={commentsCss} />
      {/* The Markdown editor in the reply bar and in a comment being edited. */}
      {data.reply === 'yes' || data.actions ? <link rel="stylesheet" href={composerCss} /> : null}
      {!none && (
        <div className="th-head">
          <Text as="h2" variant="title" size="sm" id="comments-heading" className="th-heading">
            {heading ?? t('comments', 'heading')}
          </Text>
          {!data.focus && (
            <NewSince postId={data.postId} viewerId={data.viewerId} newCount={data.newCount} comments={data.comments} drawnAt={data.now} />
          )}
          <SortLinks list={sorting} />
          <span className="pb-list-menus">
            <SortSwitch list={sorting} />
          </span>
        </div>
      )}
      {data.comments.length === 0 ? (
        <NoComments level={none ? 2 : 3} elsewhere={elsewhere} />
      ) : (
        <CommentThread
          comments={data.comments}
          postAuthorId={data.postAuthorId}
          continueHref={continueHref}
          now={now}
          authorHref={authorHref}
          labels={labels}
          locale={locale}
          maxDepth={threadDisplayDepth}
          voteDisabled={data.viewerId === null}
          onVote={vote}
          linkOf={linkOf}
          focusId={focusId}
          arrivingId={arrivingId}
          {...(canReply && { onReply: replies.open })}
          {...(renderActions && { renderActions })}
          reportBlock={reportBlock}
          busyId={busy ? acting : null}
          {...(moreItems && { moreItems })}
          editing={own.editing}
          replying={replies.replying}
        />
      )}
      {moderates && mod.dialogs(modTarget ? propsOf(modTarget) : null)}
      {reportDialog}
      {actions && own.overlays}
      {urlError && (
        <Notice tone="danger" role="alert" className="th-error">
          {t('comments', errorKey(urlError))}
        </Notice>
      )}
      <Pager
        aria-label={t('comments', data.focus ? 'pager.replies' : 'pager.comments')}
        {...(data.after ? { first: { href: pageHref(null), label: t('comments', data.focus ? 'first.replies' : 'first.comments') } } : {})}
        {...(data.next ? { next: { href: pageHref(data.next), label: t('comments', data.focus ? 'more.replies' : 'more.comments') } } : {})}
      />
      {data.removals.length > 0 && (
        <LinkedDisclosure
          id="th-removed"
          className="th-removed"
          title={t('comments', 'removed.heading', { count: data.removals.length })}
          openHref={removedHref}
          defaultExpanded={removedOpen}
        >
          <ul className="th-removed__list">
            {data.removals.map((removal) => (
              <li key={removal.id}>
                <Text size="sm">
                  <Link href={commentPath(data.postId, removal.id)}>
                    <Handle prefix="@" handle={removal.handle} />
                  </Link>
                  : {removal.reason ?? t('comments', 'removed.noReason')}
                </Text>
              </li>
            ))}
          </ul>
        </LinkedDisclosure>
      )}
      {data.reply === 'yes' ? (
        <ReplyBar
          // A deleted comment is answered as the tombstone its row shows, whoever is looking.
          target={
            target
              ? {
                  handle: replyTargetName(target, labels, (raw) => `@${neutraliseBidi(raw)}`),
                  excerpt: excerptOf(target.contentHtml),
                }
              : null
          }
          labels={replyLabels}
          markdown={markdownHelp}
          action={`/post/${data.postId}/comments`}
          fields={{ intent: 'reply', parent: targetId ?? '', ...(data.focus && { focus: data.focus.id }) }}
          onSubmit={reply}
          {...(loaded.focus && { onViewTarget: viewTarget, onPostInstead: () => setToPost(true) })}
          onCancel={() => setToPost(false)}
          pending={pending}
          {...(error && { error: t('comments', errorKey(error)) })}
          limit={limit}
        />
      ) : (
        <ReplyNotice className="th-notice" icon={data.reply === 'locked' && <LockIcon />}>
          {data.reply === 'sign-in'
            ? rich(t('comments', 'reply.signIn'), {
                signIn: (
                  <Link
                    href={`/auth/sign-in?redirect=${encodeURIComponent(data.focus ? commentPath(data.postId, data.focus.id) : postPath(data.postId))}`}
                  >
                    {t('comments', 'reply.signInLink')}
                  </Link>
                ),
              })
            : t('comments', `reply.${data.reply}`)}
        </ReplyNotice>
      )}
      {data.reply === 'yes' && (
        <Text role="status" className="pb-sr">
          {posted}
        </Text>
      )}
    </section>
  );
}
