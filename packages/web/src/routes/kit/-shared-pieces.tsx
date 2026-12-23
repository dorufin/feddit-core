import { CommentRow } from '@feddit-core/ui/components/comment-row';
import { FactList } from '@feddit-core/ui/components/fact-list';
import { InboxIcon } from '@feddit-core/ui/components/icons';
import { Link } from '@feddit-core/ui/components/link';
import { LinkPreview } from '@feddit-core/ui/components/link-preview';
import { NsfwCover } from '@feddit-core/ui/components/nsfw-cover';
import { PostRow, type Density, type PostRowCover, type RowShare } from '@feddit-core/ui/components/post-row';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { Text } from '@feddit-core/ui/components/text';
import { UnreadIcon } from '@feddit-core/ui/components/unread-dot';
import { VoteControl, type Vote } from '@feddit-core/ui/components/vote-control';
import {
  CommentRowsSkeleton,
  CommunityHeadSkeleton,
  FeedSkeleton,
  InboxSkeleton,
  PersonSkeleton,
  RailSkeleton,
  ThreadSkeleton,
} from '@feddit-core/ui/skeleton/skeletons';
import type { PostView } from '@feddit-core/schema/views';
import { useState } from 'react';
import { useTranslate } from '../../i18n/use-translate.ts';
import { useBadgeLabels, usePostCardLabels, useVoteLabels } from '../../shell/labels.ts';
import { communityPath, postPath, userPath } from '../../shell/paths.ts';
import { communityAvatarSrc, communityInitial, now, people, posts, thumbnailSrc } from './-samples.ts';
import type { Composition } from './-states.tsx';

// The Commons shared pieces' state pages (/kit/<key>), registered in -states.tsx. Sample content is
// invented; the pieces' own words come from the ui catalogue.

/** Share's menu, whose items do nothing here. */
const rowShare: RowShare = {
  name: 'Share this sample',
  copy: { label: 'Copy post link', run: () => undefined },
  via: { label: 'Share via…', run: () => undefined },
};

function Row({ post, density, voteDisabled, cover }: { post: PostView; density: Density; voteDisabled?: boolean; cover?: PostRowCover }) {
  const { locale } = useTranslate();
  return (
    <PostRow
      post={post}
      density={density}
      hrefs={{ post: postPath(post.id), community: communityPath(post.community) }}
      labels={usePostCardLabels()}
      locale={locale}
      thumbnailSrc={thumbnailSrc(post)}
      communityAvatarSrc={communityAvatarSrc(post)}
      communityInitial={communityInitial(post)}
      voteDisabled={voteDisabled}
      cover={cover}
      share={rowShare}
      headingLevel={3}
      now={now}
    />
  );
}

const rowStates = (density: Density): Composition['states'] => ({
  rest: () => <Row post={posts.link} density={density} />,
  selected: () => <Row post={{ ...posts.link, myVote: 1 }} density={density} />,
  disabled: () => <Row post={posts.link} density={density} voteDisabled />,
});

/** A comment in a list of a person's: a reply, or (`own`) one on a post of theirs, which names nobody and is marked OP. */
function Said({
  density,
  own = false,
  myVote = 0,
  voteDisabled,
}: {
  density: Density;
  own?: boolean;
  myVote?: Vote;
  voteDisabled?: boolean;
}) {
  const { t, locale } = useTranslate();
  const { vote, share } = usePostCardLabels();
  const badges = useBadgeLabels();
  const post = posts.link;
  return (
    <CommentRow
      comment={{
        id: 'kit-comment',
        contentHtml: '<p>Half a percent of cobalt, and let the iron do the work.</p>',
        publishedAt: '2026-11-09T09:00:00Z',
        counts: { upvotes: 14, downvotes: 2, comments: 0 },
        myVote,
      }}
      excerpt="Half a percent of cobalt, and let the iron do the work."
      community={post.community}
      post={{ title: post.title, byPerson: own }}
      replyTo={own ? null : people.mira}
      hrefs={{
        comment: `${postPath(post.id)}/comments/kit-comment`,
        post: postPath(post.id),
        community: communityPath(post.community),
        replyTo: own ? null : userPath(people.mira),
      }}
      density={density}
      labels={{
        vote,
        badges,
        repliedTo: t('profiles', 'comment.repliedTo'),
        commented: t('profiles', 'comment.commented'),
        reply: t('profiles', 'comment.reply'),
        share,
      }}
      locale={locale}
      communityAvatarSrc={communityAvatarSrc(post)}
      communityInitial={communityInitial(post)}
      voteDisabled={voteDisabled}
      share={rowShare}
      now={now}
    />
  );
}

const saidStates = (density: Density): Composition['states'] => ({
  rest: () => <Said density={density} />,
  selected: () => <Said density={density} own myVote={1} />,
  disabled: () => <Said density={density} voteDisabled />,
});

function Pill({ myVote = 0, disabled }: { myVote?: Vote; disabled?: boolean }) {
  const { locale } = useTranslate();
  return (
    <VoteControl
      score={95}
      myVote={myVote}
      variant="pill"
      orientation="horizontal"
      disabled={disabled}
      labels={useVoteLabels()}
      locale={locale}
    />
  );
}

function Cover({ eligible = true, pending, revealed: start = false }: { eligible?: boolean; pending?: boolean; revealed?: boolean }) {
  const { t } = useTranslate();
  const [revealed, setRevealed] = useState(start);
  return (
    <div className="kit-cover">
      <NsfwCover
        revealed={revealed}
        onReveal={() => setRevealed(true)}
        eligible={eligible}
        pending={pending}
        labels={{ hidden: t('ui', 'cover.hidden'), show: t('ui', 'cover.show') }}
      >
        <Link href="/post/kit-concealed" data-kit-concealed="">
          Concealed link
        </Link>
      </NsfwCover>
    </div>
  );
}

function Panel() {
  return (
    <div className="kit-rail pb-panels">
      <RailPanel title="About !art" action={<Link href="/c/art">See all</Link>}>
        <Text as="p" size="sm">
          Charcoal, ink and the odd watercolour. Weekly prompts on Mondays.
        </Text>
        <FactList
          size="xs"
          items={[
            { label: 'Created', value: 'Nov 3, 2026' },
            { label: 'Moderator', value: <Link href="/u/mira">@mira</Link> },
          ]}
        />
      </RailPanel>
    </div>
  );
}

function Inbox({ current }: { current?: boolean }) {
  return (
    <Link href="/inbox" aria-current={current ? 'page' : undefined} className="kit-inbox">
      <UnreadIcon unread>
        <InboxIcon />
      </UnreadIcon>{' '}
      Inbox
      <Text className="pb-sr">, 3 unread</Text>
    </Link>
  );
}

/** The shared pieces' compositions, spread into `compositions`. */
export const sharedPieces: Readonly<Record<string, Composition>> = {
  'post-row-card': { name: 'PostRow, Card', states: rowStates('card') },
  'post-row-compact': { name: 'PostRow, Compact', states: rowStates('compact') },
  'comment-row-card': { name: 'CommentRow, Card', states: saidStates('card') },
  'comment-row-compact': { name: 'CommentRow, Compact', states: saidStates('compact') },
  // A sensitive picture post in Compact: the cover's glyph on the tile, its full cover in what the expand toggle opens.
  'post-row-sensitive': {
    name: 'PostRow, Compact, sensitive',
    states: {
      rest: () => <Row post={posts.nsfw} density="compact" />,
      selected: () => <Row post={posts.nsfw} density="compact" cover={{ revealed: true }} />,
      disabled: () => <Row post={posts.nsfw} density="compact" cover={{ eligible: false }} />,
      pending: () => <Row post={posts.nsfw} density="compact" cover={{ pending: true, onRevealedChange: () => undefined }} />,
    },
  },
  'vote-pill': {
    name: 'Vote control, pill',
    states: { rest: () => <Pill />, selected: () => <Pill myVote={-1} />, disabled: () => <Pill disabled /> },
  },
  'link-preview': {
    name: 'LinkPreview',
    states: {
      rest: () => <LinkPreview href="https://www.join-lemmy.org/news/lock-and-flag" domain="join-lemmy.org" />,
      disabled: () => <LinkPreview href={null} domain="join-lemmy.org" />,
    },
  },
  'nsfw-cover': {
    name: 'NsfwCover',
    states: {
      rest: () => <Cover />,
      selected: () => <Cover revealed />,
      disabled: () => <Cover eligible={false} />,
      pending: () => <Cover pending />,
    },
  },
  'rail-panel': { name: 'RailPanel with FactList', states: { rest: Panel } },
  'unread-dot': { name: 'UnreadDot on Inbox', states: { rest: () => <Inbox />, selected: () => <Inbox current /> } },
  skeletons: {
    name: 'Skeleton hosts',
    states: {
      pending: () => (
        <div className="kit-skeletons">
          <FeedSkeleton density="card" label="Loading posts" />
          <FeedSkeleton density="compact" />
          <CommentRowsSkeleton density="card" />
          <CommentRowsSkeleton density="compact" />
          <PersonSkeleton />
          <CommunityHeadSkeleton />
          <div className="pb-panels">
            <RailSkeleton />
          </div>
          <ThreadSkeleton />
          <InboxSkeleton />
        </div>
      ),
    },
  },
};
