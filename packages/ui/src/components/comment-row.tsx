import type { ActorRef, CommentView } from '@feddit-core/schema/views';
import { useId, type ReactNode } from 'react';
import { useHydrated } from '../composer/use-hydrated.ts';
import { avatarKey } from './avatar.tsx';
import { Badge, type BadgeLabels } from './badge.tsx';
import { Button } from './button.tsx';
import { ButtonLink } from './button-link.tsx';
import { BidiText, Handle, neutraliseBidi } from './handle.tsx';
import { CommentsIcon, ShareIcon } from './icons.tsx';
import { Link } from './link.tsx';
import { NameCard } from './name-card.tsx';
import type { Density } from './post-row.tsx';
import { Prose } from './prose.tsx';
import { RowAvatar } from './row-avatar.tsx';
import { Text } from './text.tsx';
import { Time } from './time.tsx';
import { VoteControl, type Vote, type VoteControlLabels } from './vote-control.tsx';

export interface CommentRowLabels {
  vote: VoteControlLabels;
  badges: BadgeLabels;
  /** Before the handle of who the comment answers: "Replied to". */
  repliedTo: string;
  /** In its place when nobody is named: "Commented". */
  commented: string;
  reply: string;
  share: string;
}

export interface CommentRowProps {
  /** `contentHtml` is rendered and sanitised (Prose): the text Card shows. */
  comment: Pick<CommentView, 'id' | 'contentHtml' | 'publishedAt' | 'counts' | 'myVote'>;
  /** The start of the text without its markup or quotes, which Compact shows; null when nothing of it is plain text. */
  excerpt: string | null;
  community: ActorRef;
  /** The post it is under; `byPerson` when the comment's author wrote that too, which the row marks OP. */
  post: { title: string; byPerson: boolean };
  /** Who wrote the comment it answers, or null: the post itself is answered, or the viewer is not told who. */
  replyTo: ActorRef | null;
  /** `comment` is the comment's own page, where Reply leads. */
  hrefs: { comment: string; post: string; community: string; replyTo: string | null };
  density: Density;
  labels: CommentRowLabels;
  locale: string;
  /** The community's icon and the initial it shows without one, as PostRow's. */
  communityAvatarSrc: string | null;
  communityInitial: string;
  onVote?: (value: Vote) => void | Promise<void>;
  voteDisabled?: boolean;
  onShare?: () => void;
  /** The row's menu, in its top right corner as PostRow's. */
  corner?: ReactNode;
  now?: Date;
}

/**
 * One comment in a list that is not a thread (a profile's), beside PostRow in Card or Compact and on its grid
 * (post-row.css): where it was said (the community, the post), whom it answers and when, its text, and the action
 * row (vote, Reply, Share). Its author is the page's to name. Compact has PostRow's tile, with a comment's glyph, and
 * two lines of `excerpt` in place of the text, so no link in it is cut off and still takes focus. Unlike a post's row,
 * a press on its own space does nothing: the text holds links and spoilers of its own, and Reply opens the comment's
 * page.
 */
export function CommentRow({
  comment,
  excerpt,
  community,
  post,
  replyTo,
  hrefs,
  density,
  labels,
  locale,
  communityAvatarSrc,
  communityInitial,
  onVote,
  voteDisabled,
  onShare,
  corner,
  now,
}: CommentRowProps) {
  const titleId = useId();
  const hydrated = useHydrated();
  const compact = density === 'compact';
  const variant = compact ? 'ghost' : 'neutral';
  return (
    <article className="pb-post pb-said" data-density={density} aria-labelledby={titleId}>
      {compact && (
        <div className="pb-post__tile">
          <Link className="pb-post__thumb" href={hrefs.comment} tabIndex={-1} aria-hidden="true">
            <Text size="md" color="muted" className="pb-post__glyph">
              <CommentsIcon />
            </Text>
          </Link>
        </div>
      )}
      <Text as="div" size="sm" color="muted" className="pb-post__meta">
        <NameCard target={{ kind: 'community', handle: community.handle }}>
          <Link className="pb-post__community pb-link-quiet" href={hrefs.community}>
            <RowAvatar src={communityAvatarSrc} initial={communityInitial} colourKey={avatarKey('!', community.handle)} />
            <Handle prefix="!" handle={community.handle} />
          </Link>
        </NameCard>
        <Text aria-hidden="true" className="pb-said__dot">
          ·
        </Text>
        <Link id={titleId} className="pb-said__post pb-link-quiet" href={hrefs.post}>
          <BidiText text={post.title} />
        </Link>
      </Text>
      {corner && <div className="pb-post__corner">{corner}</div>}
      <div className="pb-post__body">
        <Text as="div" size="sm" color="muted" className="pb-post__meta">
          <div className="pb-meta-line">
            <span className="pb-meta-part">
              {replyTo && hrefs.replyTo ? (
                <>
                  {labels.repliedTo}
                  <NameCard target={{ kind: 'person', handle: replyTo.handle, community: community.handle }}>
                    <Link className="pb-link-muted" href={hrefs.replyTo}>
                      <Handle prefix="@" handle={replyTo.handle} />
                    </Link>
                  </NameCard>
                </>
              ) : (
                labels.commented
              )}
            </span>
            <span className="pb-meta-part">
              <Time iso={comment.publishedAt} locale={locale} now={now} />
              {post.byPerson && <Badge kind="op" labels={labels.badges} />}
            </span>
          </div>
        </Text>
        {compact
          ? excerpt && (
              <Text as="p" size="sm" className="pb-post__excerpt">
                {excerpt}
              </Text>
            )
          : comment.contentHtml && <Prose html={comment.contentHtml} />}
      </div>
      <div className="pb-post__actions">
        <VoteControl
          className="pb-post__vote"
          orientation="horizontal"
          variant="pill"
          score={comment.counts.upvotes - comment.counts.downvotes}
          myVote={comment.myVote}
          onVote={onVote}
          disabled={voteDisabled}
          labels={labels.vote}
          label={`${labels.vote.group}: ${neutraliseBidi(post.title)}`}
          locale={locale}
        />
        <ButtonLink href={hrefs.comment} variant={variant} size="sm" className="pb-post__action">
          <CommentsIcon />
          {labels.reply}
        </ButtonLink>
        {onShare && (
          // As PostRow's: disabled until the page has hydrated, gone without scripts, and in the menu in Compact on a phone.
          <Button
            variant={variant}
            size="sm"
            className="pb-post__action pb-post__share"
            aria-label={labels.share}
            onActivate={onShare}
            disabled={!hydrated}
          >
            <ShareIcon />
            <span className="pb-post__action-label">{labels.share}</span>
          </Button>
        )}
      </div>
    </article>
  );
}
