import type { ActorRef, CommentView } from '@feddit-core/schema/views';
import {
  createContext,
  Fragment,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { arrive, useFadeOut } from '../motion/arrive.ts';
import { following, glide, play, settle, timing } from '../motion/core.ts';
import { keepInView } from '../motion/mark.ts';
import { Badge, type BadgeLabels } from './badge.tsx';
import { Button } from './button.tsx';
import { ButtonLink } from './button-link.tsx';
import { forgetFold, pageFold, setFold, useFold } from './comment-folds.ts';
import { createCommentTaps, fingerOnPhone, type CommentTaps } from './comment-taps.ts';
import { buildCommentTree, type CommentNode } from './comment-tree.ts';
import { shownEdit } from './edited.ts';
import { ReportBlockItems, type ReportBlock } from './feed-row-actions.tsx';
import { ActorName } from './handle.tsx';
import { IconButton } from './icon-button.tsx';
import { ChevronDown, ChevronRight, CommentsIcon, CornerDownRightIcon, EllipsisIcon, ShieldIcon } from './icons.tsx';
import { Link } from './link.tsx';
import { Menu } from './menu.tsx';
import { NameCard } from './name-card.tsx';
import { Prose } from './prose.tsx';
import { copyLink, shareLink } from './share-link.ts';
import { ShareItems } from './share-menu.tsx';
import { Text } from './text.tsx';
import { Time } from './time.tsx';
import { useToast } from './toast.tsx';
import { VoteControl, type Vote, type VoteControlLabels } from './vote-control.tsx';

export interface CommentThreadLabels {
  vote: VoteControlLabels;
  badges: BadgeLabels;
  /** The thread's name for assistive technology: "Comments". */
  section: string;
  /** The fold button's name: "Collapse comment" or "Collapse comment and 14 replies". */
  collapse: (replies: number) => string;
  expand: (replies: number) => string;
  /** Not drawn by the Commons tree, whose fold button opens a folded comment; kept so existing label sets fit. */
  show: string;
  continueThread: string;
  /** "5 more replies" beside the continue link. */
  moreReplies: (replies: number) => string;
  /** A removed comment's tombstone: "Removed by moderators", after a shield. */
  removed: string;
  /** A deleted comment's tombstone: "Deleted by its author". */
  deleted: string;
  /** The note in place of a comment by someone the viewer blocks: "Hidden: you blocked this person." */
  blocked: string;
  edited: string;
  reply: string;
  /** The comment menu's "Share via…", where the browser has a share sheet. */
  share: string;
}

/**
 * What the Commons tree adds to the labels. Optional, so a page that only has CommentThreadLabels (the
 * gallery's index) still draws the tree; a part whose label is missing is left out.
 */
export interface CommentTreeLabels extends CommentThreadLabels {
  /** The button that opens a comment's menu: "More actions". */
  more?: string;
  /** The comment menu's name: "Comment actions". */
  menu?: string;
  /** The comment menu's first item: "Copy link to comment". */
  copyLink?: string;
  /** The toast once a comment's link is on the clipboard: "Link copied". */
  linkCopied?: string;
  /** Said when the browser refused the clipboard, before the link itself: "Copy this link:" */
  copyFailed?: string;
  /** Read before the name a deep reply answers, which the screen shows as an arrow: "in reply to". */
  inReplyTo?: string;
  /** The mark on a comment that arrived since the viewer's last visit (CommentView.isNew): "New". */
  isNew?: string;
  /** Reply's word on a comment whose reply was closed with a text in it: "Continue reply". */
  continueReply?: string;
  /** The viewer's own deleted comment's tombstone (CommentView.mine): "Deleted by you". */
  deletedMine?: string;
  /** The note under a removed comment for those told why (CommentView.removalReason): "Reason: Rule 3". */
  removalReason?: (reason: string | null) => string;
}

/** What a comment's menu is called: its button and the menu itself. */
export type CommentMenuLabels = Pick<CommentTreeLabels, 'more' | 'menu'>;

/** An item a page adds to a comment's menu (the author's Edit, a moderator's Remove comment), after Copy link and Share. */
export interface CommentMenuItem {
  id: string;
  label: string;
  onAction: () => void;
  /** `danger` for an item that destroys or removes something (the author's Delete): Mux's red menu item. */
  variant?: 'danger';
}

/** A titled group of a page's items in a comment's menu: "Your comment", "Mod tools". */
export interface CommentMenuSection {
  id: string;
  title: string;
  items: readonly CommentMenuItem[];
}

/** The reply being written in the thread, for CommentThread. */
export interface ThreadReply {
  /** The comment it answers, and the box, which its row draws under its actions. */
  id: string | null;
  box: ReactNode;
  /** The comments whose reply was closed with a text in it. */
  kept: ReadonlySet<string>;
}

export interface CommentThreadProps {
  /** A flat list in display order (core's read model); `parentId` and `depth` place each comment. */
  comments: readonly CommentView[];
  /** The post's author, to mark their comments OP; null when the page withholds it (a tombstone's). */
  postAuthorId: string | null;
  /** Where "Continue this thread" leads for a comment: its permalink page. Null for a comment that has none to offer (the one a permalink page starts from, whose replies the page pages itself). */
  continueHref: (comment: CommentView) => string | null;
  authorHref: (comment: CommentView) => string;
  labels: CommentTreeLabels;
  locale: string;
  onVote?: (comment: CommentView, value: Vote) => void | Promise<void>;
  /** The viewer cannot vote (signed out). */
  voteDisabled?: boolean;
  /** Shows a reply action when given. */
  onReply?: (comment: CommentView) => void;
  /** The comment menu's Share, in place of the share sheet `linkOf` opens (shown only where the browser has one). */
  onShare?: (comment: CommentView) => void;
  /**
   * A comment's absolute address on this site (its permalink page). With it, and the `more` and `copyLink`
   * labels, each comment shown has a More actions button for the thread's menu: Copy link, and Share where
   * the browser has a share sheet. What happened shows in the comment's row and is read out politely.
   */
  linkOf?: (comment: CommentView) => string;
  /** More actions after the built-in ones, per comment: the author's Restore, a linked comment's Mod tools, and the forms for a browser without scripts. */
  renderActions?: (comment: CommentView) => ReactNode;
  /**
   * Report and Block in a comment's menu, after Copy link and Share, as a feed row's menu has them. A removed or blocked
   * comment with either has a More actions button too.
   */
  reportBlock?: (comment: CommentView) => ReportBlock;
  /** The comment whose Report or Block is on its way: its More actions button is busy, and no menu's Block can be chosen. */
  busyId?: string | null;
  /**
   * Sections of items for a comment's menu after those, each apart under its title. A comment with any
   * item has a More actions button, a removed, deleted or blocked one too (whose menu then holds only the page's items).
   */
  moreItems?: (comment: CommentView) => readonly CommentMenuSection[];
  /**
   * The comment being edited, and what its row draws in place of its text and action row (the page's editor). Its
   * replies stay. Every row re-renders when this changes, so the page keeps it while the editor is open.
   */
  editing?: { id: string; editor: ReactNode } | null;
  /** With it Reply opens a box in the thread, and says so. Only what shows it is drawn again when it changes, not the rows. */
  replying?: ThreadReply | null;
  /** The comment a permalink page starts from: it always opens unfolded, whatever its score or an earlier fold. */
  focusId?: string | null;
  /**
   * The id of a comment the viewer has just posted: when it first shows in the thread, what lies below makes room
   * and it fades in, over a highlight that fades once. Never for comments drawn with the page.
   */
  arrivingId?: string | null;
  /** Levels drawn before the thread continues on its own page. */
  maxDepth?: number;
  /** A comment scoring below this starts folded. */
  lowScoreThreshold?: number;
  now?: Date;
}

const scoreOf = (comment: CommentView) => comment.counts.upvotes - comment.counts.downvotes;

const itemCount = (sections: readonly CommentMenuSection[] | undefined) =>
  sections?.reduce((sum, section) => sum + section.items.length, 0) ?? 0;

/** Replies the list does not hold under a comment, at any depth. */
const missingBelow = ({ comment, descendants }: CommentNode) => Math.max(0, comment.counts.comments - descendants);

/**
 * Replies the list does not hold that hang from this comment itself rather than from a reply
 * the list does hold (which says so for its own): the ones the server cut from its children,
 * so a branch the list only partly holds still shows where to continue.
 */
export const unloadedReplies = (node: CommentNode) =>
  Math.max(0, missingBelow(node) - node.children.reduce((sum, child) => sum + missingBelow(child), 0));

/** A deleted or removed comment: a tombstone, which shows neither its author nor its text. */
const isTombstone = (comment: CommentView) => comment.removed || comment.deleted;

/** A tombstone, or a comment by someone the viewer blocks: no vote, Reply, Copy link or Share. */
const isQuiet = (comment: CommentView) => isTombstone(comment) || comment.blocked === true;

/** The level from which a reply names the comment it answers: on a phone the levels stop stepping in there. */
const namesParentFrom = 3;

type Events = Pick<CommentThreadProps, 'onVote' | 'onReply' | 'onShare' | 'linkOf'>;

/** A failed Copy link's note in one comment's row, with the link to copy by hand, one at a time, which only that row re-renders for. */
interface RowNotes {
  get: (id: string) => string | null;
  /** The link the failed copy shows for copying by hand, with the note. */
  link: (id: string) => string | null;
  subscribe: (listener: () => void) => () => void;
}

function createRowNotes() {
  let current: { id: string; text: string; link: string } | null = null;
  const listeners = new Set<() => void>();
  const notes = {
    get: (id: string) => (current?.id === id ? current.text : null),
    link: (id: string) => (current?.id === id ? current.link : null),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next: typeof current) => {
      current = next;
      for (const listener of listeners) listener();
    },
  };
  return notes;
}

/** What every row of one thread shares. One object, rebuilt only when one of these changes, so a row's memo holds. */
interface RowContext {
  postAuthorId: string | null;
  continueHref: CommentThreadProps['continueHref'];
  authorHref: CommentThreadProps['authorHref'];
  labels: CommentTreeLabels;
  locale: string;
  voteDisabled: boolean | undefined;
  renderActions: CommentThreadProps['renderActions'];
  reportBlock: CommentThreadProps['reportBlock'];
  moreItems: CommentThreadProps['moreItems'];
  editing: CommentThreadProps['editing'];
  focusId: string | null;
  maxDepth: number;
  lowScoreThreshold: number;
  now: Date | undefined;
  /** Which event callbacks the page gave; the rows call the latest ones through `events`. */
  canVote: boolean;
  canReply: boolean;
  /** A comment shown has the menu's own items (Copy link, Share). */
  hasMenu: boolean;
  events: { readonly current: Events };
  /** Opens the thread's one comment menu for `comment`, beside `opener`, which takes focus back when it closes. */
  openMenu: (comment: CommentView, opener: HTMLElement) => void;
  notes: RowNotes;
  /** What a tap on each row does (comment-taps.ts). */
  folds: CommentTaps['folds'];
}

/** The note a comment's row shows after its Copy link failed: the words and the link, which the thread's status also reads out. */
function RowNote({ id, notes }: { id: string; notes: RowNotes }) {
  const text = useSyncExternalStore(
    notes.subscribe,
    () => notes.get(id),
    () => null,
  );
  const link = useSyncExternalStore(
    notes.subscribe,
    () => notes.link(id),
    () => null,
  );
  const [note, ref] = useFadeOut(useMemo(() => (text ? { text, link } : null), [text, link]));
  if (!note) return null;
  return (
    <Text ref={ref} size="sm" color="muted" className="pb-comment__notice">
      {note.text}
      {note.link && (
        <>
          {' '}
          <Text size="sm" className="pb-comment__link">
            {note.link}
          </Text>
        </>
      )}
    </Text>
  );
}

/** CommentThread's `busyId`, which only the More actions buttons read: in RowContext it would re-render every row. */
const BusyComment = createContext<string | null>(null);

/** CommentThread's `replying`, which only a row's Reply and the box's place read: in RowContext it would re-render every row. */
const Replying = createContext<ThreadReply | null>(null);

/** `quiet`: a comment that takes no reply (isQuiet) has it only while it leads to a text written before it went. */
function ReplyButton({ id, quiet, labels, onReply }: { id: string; quiet: boolean; labels: CommentTreeLabels; onReply: () => void }) {
  const replying = useContext(Replying);
  const open = replying?.id === id;
  const kept = !open && replying?.kept.has(id) === true;
  if (quiet && !kept) return null;
  return (
    <Button variant="ghost" size="xs" className="pb-comment__reply" aria-expanded={replying ? open : undefined} onActivate={onReply}>
      <CommentsIcon />
      {(kept && labels.continueReply) || labels.reply}
    </Button>
  );
}

/** Where the reply to comment `id` is written. */
function ReplyPlace({ id }: { id: string }) {
  const replying = useContext(Replying);
  return replying?.id === id && replying.box ? <div className="pb-comment__answer">{replying.box}</div> : null;
}

/** The More actions button that opens a comment's menu beside itself. */
function MoreButton({ id, label, onOpen }: { id: string; label: string; onOpen: (opener: HTMLElement) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const busy = useContext(BusyComment) === id;
  return (
    <IconButton
      ref={button}
      variant="ghost"
      size="xs"
      className="pb-comment__menu"
      aria-label={label}
      aria-haspopup="menu"
      pending={busy}
      aria-busy={busy || undefined}
      onActivate={() => button.current && onOpen(button.current)}
    >
      <EllipsisIcon />
    </IconButton>
  );
}

/**
 * Which comment's menu is open, and beside which button. The menu is modal (the page is inert behind it), so
 * closing it gives focus back to that button once it is gone, and only then runs what a page's item asked for:
 * a dialog it opens then gives focus back to the button too.
 */
function useCommentMenu<T>() {
  const [open, setOpen] = useState<{ value: T; opener: HTMLElement } | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const closing = useRef<{ opener: HTMLElement; after: (() => void) | undefined } | null>(null);
  useEffect(() => {
    if (open || !closing.current) return;
    const { opener, after } = closing.current;
    closing.current = null;
    opener.focus({ preventScroll: true });
    after?.();
  }, [open]);
  const show = useCallback((value: T, opener: HTMLElement) => {
    anchor.current = opener;
    setOpen({ value, opener });
  }, []);
  // An item's action and the menu's own close may both call this, in either order: the action is kept.
  const close = (after?: () => void) => {
    if (!open) return;
    closing.current = { opener: open.opener, after: after ?? closing.current?.after };
    setOpen(null);
  };
  return { open, anchor, show, close };
}

/**
 * A comment's menu, open beside `anchor` until it closes (`onClose`, with what to do once it has). The comment's own items
 * (`own`: the thread's Copy link and Share) come first, then Report and Block; the page's `sections` follow, each apart
 * under its title.
 */
function CommentMenu({
  anchor,
  onClose,
  labels,
  own,
  reportBlock,
  busy,
  sections,
}: {
  anchor: { readonly current: HTMLElement | null };
  onClose: (after?: () => void) => void;
  labels: CommentMenuLabels;
  own?: ReactNode;
  reportBlock: ReportBlock;
  busy: boolean;
  sections: readonly CommentMenuSection[];
}) {
  const shown = sections.filter((section) => section.items.length > 0);
  const above = Boolean(own || reportBlock.report || reportBlock.block);
  // Once the menu has closed and focus is back on its button, so a dialog an item opens gives it back there.
  const choose = (run: () => void) => () => onClose(run);
  return (
    <Menu.Root open onOpenChange={(open) => !open && onClose()}>
      <Menu.Popup anchorRef={anchor} placement="bottom-end">
        <Menu.List aria-label={labels.menu ?? labels.more}>
          {own}
          <ReportBlockItems {...reportBlock} busy={busy} apart={Boolean(own)} choose={choose} />
          {shown.map((section, index) => (
            <Fragment key={section.id}>
              {(above || index > 0) && <Menu.Separator />}
              <Menu.Section title={section.title}>
                {section.items.map((item) => (
                  <Menu.Item key={item.id} id={item.id} variant={item.variant} onAction={choose(item.onAction)}>
                    {item.label}
                  </Menu.Item>
                ))}
              </Menu.Section>
            </Fragment>
          ))}
        </Menu.List>
      </Menu.Popup>
    </Menu.Root>
  );
}

/**
 * One comment and its replies. Memoised, with its fold its own: folding a comment re-renders that row
 * alone (its replies unmount once it has faded), and a re-render of the page above, such as choosing which
 * comment to answer, re-renders no row. A fold the reader makes is kept for the visit (comment-folds.ts); a
 * low score folds by default. The inner function has a name of its own: named `CommentRow`, it would shadow
 * the memoised row inside its body, and the replies it draws would not be memoised.
 */
const CommentRow = memo(function CommentRowBody({
  node,
  level,
  parentAuthor,
  ctx,
}: {
  node: CommentNode;
  level: number;
  /** Who wrote the comment this one answers, when that comment is shown with its author (not a tombstone). */
  parentAuthor: ActorRef | null;
  ctx: RowContext;
}) {
  const { comment } = node;
  const { labels } = ctx;
  // The comment a permalink starts from keeps its fold to this page, and starts open.
  const focus = comment.id === ctx.focusId;
  const foldKey = focus ? pageFold(comment.id) : comment.id;
  const toggled = useFold(foldKey);
  useEffect(() => (focus ? () => forgetFold(foldKey) : undefined), [focus, foldKey]);
  const gone = isTombstone(comment);
  // A comment by someone the viewer blocks keeps its place and its author line, without its text or the vote and reply.
  const blocked = !gone && comment.blocked === true;
  const quiet = isQuiet(comment);
  const lowScore = !quiet && !focus && scoreOf(comment) < ctx.lowScoreThreshold;
  // The menu: its own items on a comment shown, the page's on any (a moderator restores a removed one from it).
  const { report, block } = ctx.reportBlock?.(comment) ?? {};
  const menu = (ctx.hasMenu && !quiet) || Boolean(report || block) || itemCount(ctx.moreItems?.(comment)) > 0;
  // The page's editor in place of the text and the action row (never on a tombstone, which has no text to edit).
  const editor = !gone && ctx.editing?.id === comment.id ? ctx.editing.editor : null;
  const isFolded = toggled ?? lowScore;
  // Folded for its score and never toggled: drawn all the same and hidden by the stylesheet while scripts
  // run, so a browser without them, whose fold button cannot open it, still reads it.
  const softFolded = isFolded && toggled === undefined;
  const row = useRef<HTMLLIElement>(null);
  const main = useRef<HTMLDivElement>(null);
  const foldButton = useRef<HTMLButtonElement>(null);
  // Set from a fold until the main part has faded out, which keeps it drawn (and inert) meanwhile.
  const [closing, setClosing] = useState(false);
  // Bumped by every press, so the steps of an older fold's motion stop.
  const pressed = useRef(0);
  // The fold (5B): its state changes at the press. Folding, the main part fades, then goes and what
  // follows glides up; opening, what follows glides down to make room, then the main part fades in. A press
  // midway turns it back from where it is. Under reduced motion it goes and comes at once, as before.
  // By a finger on a phone (`tapped`), which may be far down a long comment, a fold ends with the author line in view.
  const toggle = (tapped: boolean) => {
    const fold = !isFolded;
    const write = () => setFold(foldKey, fold);
    const press = ++pressed.current;
    const li = row.current;
    const part = main.current;
    const land = () => {
      if (tapped && fold && li) keepInView(li);
    };
    if (part?.contains(document.activeElement)) foldButton.current?.focus({ preventScroll: tapped });
    const fade = li && timing(fold ? 'dismiss' : 'reveal', li);
    if (!li || !fade) {
      if (part) settle(part);
      flushSync(() => {
        setClosing(false);
        write();
      });
      return land();
    }
    if (fold && part) {
      setClosing(true);
      write();
      const from = Number(getComputedStyle(part).opacity);
      void play(part, { opacity: [from, 0] }, fade.tween, fade.settle, true).then(() => {
        if (press !== pressed.current) return;
        void glide(following(li), () => {
          flushSync(() => setClosing(false));
          land();
        });
      });
    } else if (closing && part) {
      // Back before it went: in again from where it is.
      setClosing(false);
      write();
      void play(part, { opacity: [Number(getComputedStyle(part).opacity), 1] }, fade.tween, fade.settle);
    } else {
      void glide(following(li), () => flushSync(write));
      const room = timing('interaction', li);
      if (main.current && room)
        void play(main.current, { opacity: [0, 1] }, { ...fade.tween, delay: room.spring.visualDuration }, fade.settle + room.settle);
    }
  };
  const { folds } = ctx;
  useLayoutEffect(() => {
    if (row.current) folds.set(row.current, () => toggle(true));
  });
  // Both flags show one label, removed: a shield and the words, in the label weight. A deleted one is a quiet line,
  // which tells the viewer when it is their own.
  const tombstone = comment.removed ? (
    <>
      <ShieldIcon className="pb-comment__shield" />
      <Text size="sm" variant="label" color="default">
        {labels.removed}
      </Text>
    </>
  ) : comment.mine && labels.deletedMine ? (
    labels.deletedMine
  ) : (
    labels.deleted
  );
  // Why it was removed, for those the page was given the reason for (its author, the moderators).
  const reason =
    comment.removed && comment.removalReason !== undefined && labels.removalReason ? labels.removalReason(comment.removalReason) : null;
  const replies = node.descendants;
  // Past our own cap the replies the list holds are not drawn; above it, only the ones it leaves out count.
  const capped = level >= ctx.maxDepth - 1;
  const more = capped ? replies + missingBelow(node) : unloadedReplies(node);
  const href = more > 0 ? ctx.continueHref(comment) : null;
  const drawn = !isFolded || softFolded || closing;
  const kids = drawn && !capped && node.children.length > 0;
  // Replies drawn under this comment: the thread line beside them is the fold button's target too.
  const lined = kids && !isFolded;
  const answers = level >= namesParentFrom && parentAuthor && labels.inReplyTo ? parentAuthor : null;

  return (
    <li
      ref={row}
      className="pb-comment"
      id={`comment-${comment.id}`}
      data-level={Math.min(level, 9)}
      data-folded={isFolded || undefined}
      data-soft={softFolded || undefined}
      data-lined={lined || undefined}
      data-tombstone={gone || undefined}
      data-focus={focus || undefined}
      data-new={(comment.isNew && !gone) || undefined}
      data-editing={editor ? true : undefined}
    >
      <div className="pb-comment__head">
        <IconButton
          ref={foldButton}
          size="sm"
          className="pb-comment__fold"
          aria-expanded={!isFolded}
          aria-label={isFolded ? labels.expand(replies) : labels.collapse(replies)}
          onActivate={({ pointerType }) => toggle(fingerOnPhone(pointerType))}
        >
          {/* One chevron, turned by the stylesheet while folded. */}
          <ChevronDown />
        </IconButton>
        <div className="pb-meta-line pb-comment__meta">
          {gone ? (
            // A tombstone keeps its place and its replies, and says what it was: nothing of its author (to the author, that it is theirs).
            <Text size="sm" color="muted" className="pb-meta-part pb-comment__tombstone">
              {tombstone}
            </Text>
          ) : (
            <span className="pb-meta-part pb-comment__by">
              <NameCard
                target={{
                  kind: 'person',
                  handle: comment.author.handle,
                  post: comment.postId,
                  comment: comment.id,
                  moderator: comment.authorBadge === 'moderator',
                }}
              >
                <Link className="pb-comment__author pb-link-muted" href={ctx.authorHref(comment)}>
                  <ActorName actor={comment.author} />
                </Link>
              </NameCard>
              {comment.author.id === ctx.postAuthorId && <Badge kind="op" labels={labels.badges} />}
              {comment.authorBadge && <Badge kind={comment.authorBadge} labels={labels.badges} />}
            </span>
          )}
          {answers && (
            <Text size="sm" color="muted" className="pb-meta-part pb-comment__to">
              <CornerDownRightIcon />
              <Text className="pb-sr">{labels.inReplyTo} </Text>
              <ActorName actor={answers} />
            </Text>
          )}
          <Text size="sm" color="muted" className="pb-meta-part pb-comment__when">
            <Text size="sm" color="muted">
              <Time iso={comment.publishedAt} locale={ctx.locale} now={ctx.now} />
              {shownEdit(comment) && `\u00a0· ${labels.edited}`}
            </Text>
            {comment.isNew && !gone && labels.isNew && (
              <Badge tone="success" className="pb-comment__new">
                {labels.isNew}
              </Badge>
            )}
          </Text>
        </div>
      </div>
      {drawn && (
        <div ref={main} className="pb-comment__main" inert={closing || undefined}>
          {blocked ? (
            <Text as="p" size="sm" color="muted" className="pb-comment__note">
              {labels.blocked}
            </Text>
          ) : reason ? (
            <Text as="p" size="sm" color="muted" className="pb-comment__note">
              {reason}
            </Text>
          ) : (
            !editor && !gone && comment.contentHtml !== null && <Prose html={comment.contentHtml} size="sm" className="pb-comment__text" />
          )}
          {editor ? (
            <div className="pb-comment__editor">{editor}</div>
          ) : (
            <div className="pb-comment__actions">
              {!quiet && (
                <VoteControl
                  orientation="horizontal"
                  size="xs"
                  score={scoreOf(comment)}
                  myVote={comment.myVote}
                  onVote={ctx.canVote ? (value) => ctx.events.current.onVote?.(comment, value) : undefined}
                  disabled={ctx.voteDisabled}
                  labels={labels.vote}
                  locale={ctx.locale}
                />
              )}
              {ctx.canReply && (
                <ReplyButton id={comment.id} quiet={quiet} labels={labels} onReply={() => ctx.events.current.onReply?.(comment)} />
              )}
              {menu && labels.more && <MoreButton id={comment.id} label={labels.more} onOpen={(opener) => ctx.openMenu(comment, opener)} />}
              {ctx.renderActions?.(comment)}
              {ctx.hasMenu && !quiet && <RowNote id={comment.id} notes={ctx.notes} />}
            </div>
          )}
          <ReplyPlace id={comment.id} />
          {kids && (
            <div className="pb-comment__kids">
              <ul className="pb-comment__list">
                {node.children.map((child) => (
                  <CommentRow key={child.comment.id} node={child} level={level + 1} parentAuthor={gone ? null : comment.author} ctx={ctx} />
                ))}
              </ul>
            </div>
          )}
          {href && (
            <div className="pb-comment__kids pb-comment__more">
              <ButtonLink href={href} variant="neutral" size="sm">
                {labels.continueThread}
                <ChevronRight />
              </ButtonLink>{' '}
              <Text size="sm" color="muted">
                {labels.moreReplies(more)}
              </Text>
            </div>
          )}
        </div>
      )}
    </li>
  );
});

/**
 * The comment tree (Commons), from Mux UI parts: indented levels with a thread line in Mux tokens, a fold
 * IconButton per comment that stays where it is folded or open (its target runs down that line, so a click
 * on the line folds: comment-thread.css; on a phone a tap on the comment does too: comment-taps.ts),
 * low-score comments folded, removed and deleted comments as a
 * tombstone (their label, never their author or text, one label for a comment that is both: removed, with the reason
 * for those the page was given it), a
 * comment by someone the viewer blocks as a note under its author line (its replies stay), past the third
 * level the name each reply answers, and a "Continue this thread" link wherever the list leaves replies
 * out, because the depth cap cuts the branch or the server cut a branch it only partly sent. Each comment
 * shown has its vote, Reply and a More actions button for the thread's one menu (Copy link, Share, then the page's
 * Report and Block and its `moreItems` sections, which a tombstone's menu holds alone), and the comment being `editing` the page's
 * editor in place of its text and actions; the one being answered (`replying`) has the reply's box under its actions. It fetches nothing: the page passes the list and
 * the callbacks.
 *
 * Pass `now` (the server's clock, sent with the data) so the server and the browser print the same ages.
 * Each comment is a memoised row. The event callbacks (onVote, onReply, onShare) and `linkOf` may change
 * identity freely; the functions called while rendering (continueHref, authorHref, renderActions, reportBlock,
 * moreItems, the labels) re-render every row when their identity changes, so a page keeps them stable.
 */
export const CommentThread = memo(function CommentThread({
  comments,
  postAuthorId,
  continueHref,
  authorHref,
  labels,
  locale,
  onVote,
  voteDisabled,
  onReply,
  onShare,
  linkOf,
  renderActions,
  reportBlock,
  busyId = null,
  moreItems,
  editing = null,
  replying = null,
  focusId = null,
  arrivingId = null,
  maxDepth = 6,
  lowScoreThreshold = -5,
  now,
}: CommentThreadProps) {
  const roots = useMemo(() => buildCommentTree(comments), [comments]);
  const events = useRef<Events>({ onVote, onReply, onShare, linkOf });
  useLayoutEffect(() => {
    events.current = { onVote, onReply, onShare, linkOf };
  });
  const [canVote, canReply] = [Boolean(onVote), Boolean(onReply)];
  const canCopy = Boolean(linkOf && labels.copyLink);
  const canShare = Boolean(onShare || linkOf);
  const hasMenu = Boolean(labels.more) && (canCopy || canShare);
  const [notes] = useState(createRowNotes);
  const [{ folds, onPointerDown, onClick }] = useState(createCommentTaps);
  // A failed Copy link, read out politely from one place (a row's own note is not a live region).
  const [status, setStatus] = useState('');
  const toast = useToast();

  // The viewer's new comment, once, when the data that holds it is drawn (it may land after its id is known).
  const box = useRef<HTMLDivElement>(null);
  const arrived = useRef(new Set<string>());
  useLayoutEffect(() => {
    if (!arrivingId || arrived.current.has(arrivingId)) return;
    const row = box.current?.querySelector<HTMLElement>(`#comment-${CSS.escape(arrivingId)}`);
    if (!row) return;
    arrived.current.add(arrivingId);
    // A first reply brings its parent's column of replies with it, which is what takes the room.
    const column = row.parentElement?.children.length === 1 ? row.parentElement.closest<HTMLElement>('.pb-comment__kids') : null;
    arrive(row, { wash: true, room: column ?? row });
  }, [arrivingId, comments]);

  // One menu for every comment, opened beside the button pressed; it gives focus back to that button.
  const { open: menu, anchor, show: openMenu, close: closeMenu } = useCommentMenu<CommentView>();

  const ctx = useMemo<RowContext>(
    () => ({
      postAuthorId,
      continueHref,
      authorHref,
      labels,
      locale,
      voteDisabled,
      renderActions,
      reportBlock,
      moreItems,
      editing,
      focusId,
      maxDepth,
      lowScoreThreshold,
      now,
      canVote,
      canReply,
      hasMenu,
      events,
      openMenu,
      notes,
      folds,
    }),
    [
      postAuthorId,
      continueHref,
      authorHref,
      labels,
      locale,
      voteDisabled,
      renderActions,
      reportBlock,
      moreItems,
      editing,
      focusId,
      maxDepth,
      lowScoreThreshold,
      now,
      canVote,
      canReply,
      hasMenu,
      openMenu,
      notes,
      folds,
    ],
  );

  /**
   * Says what Copy link (or a Share that fell back to it) did: a copy in a toast, a failure in the comment's row with
   * the link to copy by hand, kept until the next copy, and read out by the thread's status.
   */
  const tell = (comment: CommentView, outcome: 'copied' | 'failed', link: string) => {
    if (outcome === 'copied') {
      notes.set(null);
      setStatus('');
      if (labels.linkCopied) toast.add(labels.linkCopied, { variant: 'success' });
      return;
    }
    if (!labels.copyFailed) return;
    notes.set({ id: comment.id, text: labels.copyFailed, link });
    setStatus(`${labels.copyFailed} ${link}`);
  };

  const run = async (act: 'copy' | 'share') => {
    if (!menu) return;
    const { value: comment } = menu;
    const { onShare: share, linkOf: address } = events.current;
    if (act === 'share' && share) return share(comment);
    if (!address) return;
    const link = address(comment);
    const outcome = act === 'copy' ? await copyLink(link) : await shareLink(link);
    if (outcome === 'copied' || outcome === 'failed') tell(comment, outcome, link);
  };

  return (
    // A tap is a finger's shortcut to the fold button, which stays the control; one pair of handlers for every comment.
    <div ref={box} className="pb-thread" onPointerDown={onPointerDown} onClick={onClick}>
      <ul className="pb-comment__list" aria-label={labels.section}>
        <BusyComment value={busyId}>
          <Replying value={replying}>
            {roots.map((root) => (
              <CommentRow key={root.comment.id} node={root} level={0} parentAuthor={null} ctx={ctx} />
            ))}
          </Replying>
        </BusyComment>
      </ul>
      {/* Mounted only while open, so a thread at rest renders no menu; whether there is a share sheet is the browser's to say. */}
      {menu && (
        <CommentMenu
          anchor={anchor}
          labels={labels}
          reportBlock={reportBlock?.(menu.value) ?? {}}
          busy={busyId !== null}
          sections={moreItems?.(menu.value) ?? []}
          onClose={closeMenu}
          own={
            hasMenu &&
            !isQuiet(menu.value) && (
              <ShareItems
                copy={canCopy && labels.copyLink ? { label: labels.copyLink, run: () => void run('copy') } : undefined}
                via={canShare ? { label: labels.share, run: () => void run('share') } : undefined}
              />
            )
          }
        />
      )}
      {hasMenu && (
        <Text role="status" className="pb-sr">
          {status}
        </Text>
      )}
    </div>
  );
});
