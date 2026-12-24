import type { PostView } from '@feddit-core/schema/views';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { CommentsIcon } from '@feddit-core/ui/components/icons';
import { VoteControl, type Vote } from '@feddit-core/ui/components/vote-control';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { useVoteLabels } from '../../../shell/labels.ts';
import { postPath } from '../../../shell/paths.ts';
import { AlsoButton } from '../../-cross-posts/also-button.tsx';
import { PostShare } from './share.tsx';

/**
 * The post's pill row (Commons' PostActions): the vote on its pill, the comments count (a link to the
 * thread, named by its count), and while the post is shown Share and where else its link is discussed.
 */
export function PostPills({
  post,
  onVote,
  voteDisabled,
  share,
  crossPost,
}: {
  post: PostView;
  onVote?: (value: Vote) => void | Promise<void>;
  voteDisabled: boolean;
  /** Share: not for a withheld post. */
  share: boolean;
  /** Cross-post among Share's choices: where it leads. */
  crossPost?: string | undefined;
}) {
  const { t, locale } = useTranslate();
  const voteLabels = useVoteLabels();
  const count = post.counts.comments;
  return (
    <div className="post-actions">
      <VoteControl
        variant="pill"
        orientation="horizontal"
        score={post.counts.upvotes - post.counts.downvotes}
        myVote={post.myVote}
        onVote={onVote}
        disabled={voteDisabled}
        labels={{ ...voteLabels, group: t('posts', 'vote.group') }}
        locale={locale}
      />
      <ButtonLink
        href="#comments"
        variant="neutral"
        size="sm"
        className="post-pill post-pill--count"
        aria-label={count === 1 ? t('posts', 'comments.one') : t('posts', 'comments.other', { count })}
      >
        <CommentsIcon />
        <span>{new Intl.NumberFormat(locale).format(count)}</span>
      </ButtonLink>
      {share && <PostShare path={postPath(post.id)} title={post.title} crossPost={crossPost} />}
      {share && <AlsoButton id={post.id} count={post.crossPosts} />}
    </div>
  );
}
