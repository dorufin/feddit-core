import { FeedRowActions } from '@feddit-core/ui/components/feed-row-actions';
import { PostRow, type Density } from '@feddit-core/ui/components/post-row';
import { SavedMarker } from '@feddit-core/ui/components/saved-marker';
import { useToast } from '@feddit-core/ui/components/toast';
import { useRef } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { usePostCardLabels } from '../../../shell/labels.ts';
import { communityPath, crossPostHref, postPath } from '../../../shell/paths.ts';
import { sourceOf } from '../../post/-ui/actions/menu-actions.ts';
import { castVoteFn } from '../../post/-vote.ts';
import { useRowSave } from '../../saved/-ui/use-row-save.ts';
import { AlsoButton } from '../../-cross-posts/also-button.tsx';
import type { FeedItem } from './items.ts';
import { RowJoin } from './row-join.tsx';
import { useReportBlock, useRowShare } from './row-menu.ts';
import type { acknowledgeVote } from './votes.ts';

// A post's row with what the web app gives it (its vote, Join, Share and menu), for every list of posts: the feeds',
// a community's and a profile's.

/** A row and the clock its age prints against (the server's, for the answer it came with). */
export type Row = FeedItem & { now: string };

/**
 * One row: the post, its vote (a refusal or a failed request says so, then throws, which puts the
 * arrows and the score back), Share and its menu, where else its link is discussed, and the More menu with Open at source (a post from another
 * server), Save, Report and Block (row-menu.ts). With none of these (signed out, a post of this site) there is no More.
 */
export function FeedRow({
  row: { post, thumbnailSrc, pictureSrc, communityAvatarSrc, communityInitial, now, standing },
  density,
  signedIn,
  hydrated,
  voteFailed,
  voted,
}: {
  row: Row;
  density: Density;
  signedIn: boolean;
  hydrated: boolean;
  voteFailed: () => void;
  voted: typeof acknowledgeVote;
}) {
  const { t, locale } = useTranslate();
  const postLabels = { ...usePostCardLabels(), voteOn: (title: string) => t('posts', 'vote.on', { title }) };
  const save = useRowSave(post);
  const more = useReportBlock({ target: { kind: 'post', id: post.id }, author: post.author, removed: post.removed, deleted: post.deleted });
  const gone = post.deleted || post.removed;
  const source = sourceOf(post, gone);
  const { share, more: link } = useRowShare(postPath(post.id), post.title, density, {
    crossPost: signedIn && !gone ? crossPostHref(post.id) : undefined,
  });
  return (
    <PostRow
      post={post}
      density={density}
      hrefs={{ post: postPath(post.id), community: communityPath(post.community) }}
      labels={postLabels}
      locale={locale}
      onVote={async (value) => {
        try {
          const result = await castVoteFn({ data: { target: { kind: 'post', id: post.id }, value } });
          if (!result.ok) throw new Error(result.reason);
          voted(post.id, result.value, result.tally);
        } catch (error) {
          voteFailed();
          throw error;
        }
      }}
      voteDisabled={!signedIn || post.deleted}
      now={new Date(now)}
      thumbnailSrc={thumbnailSrc}
      pictureSrc={pictureSrc}
      communityAvatarSrc={communityAvatarSrc}
      communityInitial={communityInitial}
      savedMarker={save.saved && <SavedMarker label={t('saves', 'action.saved')} confirm={save.mark?.saved === true} />}
      share={share}
      actions={<AlsoButton id={post.id} count={post.crossPosts} row={density === 'compact' ? 'ghost' : 'neutral'} />}
      // Only where the page sent a standing: signed in, and not Subscribed, Moderating or the community's own page.
      join={standing && <RowJoin community={post.community} standing={standing} />}
      corner={
        <>
          <FeedRowActions
            labels={{ more: t('feeds', 'row.more', { title: post.title }), list: t('feeds', 'row.list') }}
            {...link}
            disabled={!hydrated}
            source={source ? { label: t('posts', 'action.source'), href: source } : undefined}
            save={signedIn && !post.deleted ? save : undefined}
            report={more.report}
            block={more.block}
            busy={more.busy}
          />
          {more.dialog}
        </>
      }
    />
  );
}

/**
 * Says that a vote was not saved, in a Mux toast (the root's ToastProvider; announced, since a
 * toast is an alert). A burst of failures (several queued votes, or votes on several posts with an
 * expired session) gives one toast: no other is added while it shows.
 */
export function useVoteFailedToast() {
  const toast = useToast();
  const { t } = useTranslate();
  const showing = useRef(false);
  return () => {
    if (showing.current) return;
    showing.current = true;
    toast.add(t('feeds', 'vote.failed.body'), {
      title: t('feeds', 'vote.failed.title'),
      variant: 'danger',
      onDismiss: () => {
        showing.current = false;
      },
    });
  };
}
