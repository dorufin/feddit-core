import type { MouseEvent, ReactNode } from 'react';
import { Badge } from '@feddit-core/ui/components/badge';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { Card } from '@feddit-core/ui/components/card';
import { Group } from '@feddit-core/ui/components/group';
import { BidiText, neutraliseBidi } from '@feddit-core/ui/components/handle';
import { ExternalLinkIcon } from '@feddit-core/ui/components/icons';
import { Image } from '@feddit-core/ui/components/image';
import { Link } from '@feddit-core/ui/components/link';
import { Notice } from '@feddit-core/ui/components/notice';
import { PostMeta } from '@feddit-core/ui/components/post-row';
import { Prose } from '@feddit-core/ui/components/prose';
import { useSaveConfirm } from '@feddit-core/ui/components/save-confirm.ts';
import { SavedMarker } from '@feddit-core/ui/components/saved-marker';
import { Text } from '@feddit-core/ui/components/text';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { readyViewer, usePictureViewer } from '@feddit-core/ui/picture-viewer/open-picture.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { communityPath, postPath, userPath } from '../../../shell/paths.ts';
import { useRecordRecent } from '../../../shell/recent-posts.ts';
import { GateNotice, HideNsfwForm } from '../../c/-ui/gate.tsx';
import { acknowledgeVote } from '../../index/-feed/votes.ts';
import { castVoteFn } from '../-vote.ts';
import type { PostPageData } from '../-load.ts';
import type { ContentActionProps } from '../../-actions/props.ts';
import { NameCardsProvider } from '../../-cards/name-cards.tsx';
import { contentModForms, ModDialogs, ModMenu, ModRailPanel, useModDialog } from '../../modlog/-ui/mod-tools.tsx';
import { ThreadSection } from '../$id/comments/-ui/thread-section.tsx';
import { PostModerate } from './actions/moderate.tsx';
import { ActionForm } from './action-form.tsx';
import { useBack } from './back.ts';
import { refusalText } from './errors.ts';
import { FollowBell, FollowBellButton, useFollowThread } from './follow-thread.tsx';
import { PostHeader } from './post-header.tsx';
import { PostMenu, PostMenuFallback } from './post-menu.tsx';
import { GateRail, PostAside, PostInfo } from './post-rail.tsx';
import { PostPills } from './post-pills.tsx';
import { RemovedPost } from './removed-post.tsx';
import { isWithheld } from '../-withheld.ts';

// The post page (Commons' Thread.tsx, PostDetail): its view header, the post (a feed row's meta line, title, flags, picture or link, body, the pill row of vote, comments, Share and Copy link, then
// the author's Restore on their deleted post and the moderate slot for MODF, for a signed-in viewer; a moderator's
// tools pin it too), the thread, and the rail. Left out on purpose: lock authoring, hide, crosspost and post series.
// Follow thread is the view header's bell (follow-thread.tsx), and Open at source (a post from another server, signed out
// too), Save, Report, Block and the author's Edit and Delete are in the More menu at the header's end (post-menu.tsx), as forms under the pills without scripts. A saved post says so in its byline. The NSFW gate
// replaces the post (GateNotice, from the loader's `kind: 'gate'`), and tombstone states withhold their
// content in core (readPost); this only lays out what it was given.

export function PostPage({ data, error }: { data: PostPageData; error?: string | undefined }) {
  useRouteHydrated();
  if (data.kind === 'removed') return <RemovedPost data={data} error={error} />;
  return data.kind === 'gate' ? (
    <>
      {/* A follower whose thread is gated since keeps its Unfollow: a plain form, so it works without scripts. */}
      <PostHeader handle={data.handle} trailing={data.unfollow && <FollowBellButton postId={data.unfollow} on pending={false} />} />
      <GateNotice data={data} error={error} />
      <GateRail handle={data.handle} />
    </>
  ) : (
    <PostContent data={data} error={error} />
  );
}

/** A link post's picture, or its card. */
function PostMedia({ data }: { data: Extract<PostPageData, { kind: 'post' }> }) {
  const { url, title } = data.post;
  if (!url) return null;
  return data.image ? (
    <PostPicture url={url} src={data.image} title={title} />
  ) : (
    <LinkCard url={url} domain={data.domain} thumbnail={data.thumbnail} />
  );
}

/**
 * An image post's picture. A plain press opens it in the viewer, as in the feed, once the page has hydrated; until then,
 * without scripts, with a modifier key and when the viewer does not load it is a link to the picture's address, in a new
 * tab. `src` is the picture itself, not a smaller copy, so the viewer has nothing larger to load.
 */
function PostPicture({ url, src, title }: { url: string; src: string; title: string }) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  const { viewer, open, close } = usePictureViewer<HTMLAnchorElement>();
  const name = neutraliseBidi(title);
  return (
    <>
      <Link
        className="post-image"
        href={url}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        {...(hydrated && {
          'aria-label': t('ui', 'post.picture.view', { title: name }),
          'aria-haspopup': 'dialog' as const,
          onClick: (event: MouseEvent<HTMLAnchorElement>) =>
            open(event, event.currentTarget, () => window.open(url, '_blank', 'noopener,noreferrer')),
          onPointerEnter: readyViewer,
          onPointerDown: readyViewer,
          onFocus: readyViewer,
        })}
      >
        <Image src={src} alt={name} loading="lazy" radius="md" fit="contain" className="post-image__img" />
      </Link>
      {viewer && <viewer.View from={viewer.from} title={name} close={t('ui', 'post.picture.close')} onClosed={close} />}
    </>
  );
}

/** A link post's card: its picture over the domain and the address. One link, Open, whose area is the whole card (post.css). */
function LinkCard({ url, domain, thumbnail }: { url: string; domain: string | null; thumbnail: string | null }) {
  const { t } = useTranslate();
  const address = neutraliseBidi(url.replace(/^https?:\/\//, ''));
  const host = domain ? neutraliseBidi(domain) : address;
  return (
    <div className="post-link">
      {thumbnail && (
        <div className="post-link__picture">
          {/* Not lazy: it is in the first screen. Keyed, so the next post never shows this one's picture while its own loads. */}
          <Image key={thumbnail} src={thumbnail} alt="" className="post-link__image" />
        </div>
      )}
      <div className="post-link__bar">
        {/* Someone else's address: isolated and left to right, like a handle's host. */}
        <div className="post-link__text">
          <Text size="sm" variant="label" className="post-link__domain">
            <bdi dir="ltr">{host}</bdi>
          </Text>
          <Text size="xs" color="muted" className="post-link__url">
            <bdi dir="ltr">{address}</bdi>
          </Text>
        </div>
        <ButtonLink
          href={url}
          variant="outline"
          size="sm"
          target="_blank"
          rel="noopener noreferrer nofollow ugc"
          aria-label={t('posts', 'link.openLabel', { domain: host })}
        >
          {t('posts', 'link.open')}
          <ExternalLinkIcon />
          <span className="post-link__area" />
        </ButtonLink>
      </div>
    </div>
  );
}

function PostContent({ data, error }: { data: Extract<PostPageData, { kind: 'post' }>; error?: string | undefined }) {
  const { t, locale } = useTranslate();
  const { post, moderator, viewerId, viewerAdmin } = data;
  const back = postPath(post.id);
  const isAuthor = viewerId === post.author.id;
  const withheld = post.deleted ? 'deleted' : post.removed && !moderator ? 'removed' : null;
  // Recent posts (the feeds' tile) remembers a post that is shown, not a tombstone or one removed.
  useRecordRecent(post.deleted || post.removed ? null : post.id);
  const count = post.counts.comments;
  const countLabel = count === 1 ? t('posts', 'comments.one') : t('posts', 'comments.other', { count });
  // Follow thread for a signed-in reader of a live post; Unfollow stays wherever the thread is followed.
  const followable = viewerId !== null && (post.watching === true || (!post.removed && !post.deleted));
  const follow = useFollowThread(post.id, post.watching === true);
  const here = useBack(back);
  // What the More menu's Save just did: its trigger and the byline's Saved marker answer it together.
  const saveConfirm = useSaveConfirm();
  const badgeLabels = { admin: t('posts', 'badge.admin'), moderator: t('posts', 'badge.moderator'), op: '' };
  // A tombstone's author comes only to staff and the author (-withheld.ts postForViewer).
  const withheldAuthor = isWithheld(post.author);
  // The slots get the post for a signed-in viewer; a removed or deleted post still has them for staff (a
  // moderator restores it). Where its author is withheld, as in the thread, there is no slot at all.
  const actions: ContentActionProps | null =
    viewerId && !withheldAuthor
      ? {
          target: { kind: 'post', id: post.id },
          author: post.author,
          community: post.community,
          removed: post.removed,
          deleted: post.deleted,
          viewer: { actorId: viewerId, moderator, admin: viewerAdmin },
          back,
          pins: { community: post.featured, home: post.featuredLocal },
          locked: post.locked,
        }
      : null;
  // A moderator's tools, in the aside and (where it gives way) the action row, opening dialogs (modlog/-ui/mod-tools.tsx).
  const modForms = actions ? contentModForms(t, 'post', actions) : [];
  const modDialog = useModDialog(modForms);

  const aside = {
    post,
    authorAvatar: data.avatars.author,
    community: data.community,
    withheld: withheld !== null,
    facts: data.facts,
    back: here,
  };

  let body: ReactNode;
  if (withheld) {
    body = (
      <Card.Root variant="filled" padding="md" className="post-notice" data-state={withheld}>
        <Text as="h1" variant="title" size="md" className="post-notice__title">
          {t('posts', withheld === 'deleted' && isAuthor ? 'deleted.titleMine' : `${withheld}.title`)}
        </Text>
        <Text as="p" color="muted" className="post-notice__body">
          {t('posts', `${withheld}.body`)}
        </Text>
      </Card.Root>
    );
  } else {
    body = (
      <div className="post-content">
        <Text as="h1" variant="title" size="md" id="post-title" className="post-title">
          <BidiText text={post.title} />
        </Text>
        {(post.locked || post.featured || post.featuredLocal || post.sensitive || post.nsfl || data.spoiler) && (
          <div className="post-flags">
            {(post.featured || post.featuredLocal) && <Badge kind="pinned">{t('posts', 'flag.pinned')}</Badge>}
            {post.locked && <Badge kind="locked">{t('posts', 'flag.locked')}</Badge>}
            {post.nsfl ? (
              <Badge kind="nsfl">{t('posts', 'flag.nsfl')}</Badge>
            ) : (
              post.sensitive && <Badge kind="nsfw">{t('posts', 'flag.sensitive')}</Badge>
            )}
            {data.spoiler && <Badge tone="warning">{t('posts', 'flag.spoiler')}</Badge>}
            {(post.sensitive || post.nsfl) && viewerId && <HideNsfwForm handle={post.community.handle} back={back} />}
          </div>
        )}
        <PostMedia data={data} />
        {/* The HTML comes from the Markdown renderer or the sanitiser (-load.ts), never from anywhere else. */}
        {post.contentHtml && <Prose className="post-text" size="sm" html={post.contentHtml} />}
      </div>
    );
  }

  return (
    <>
      <PostHeader
        handle={post.community.handle}
        trailing={
          <>
            {followable && <FollowBell postId={post.id} follow={follow} />}
            <PostInfo {...aside} />
            {/* Last, at every width (on a phone the drawer's button follows the page's actions). */}
            <PostMenu post={post} actions={actions} withheld={withheld !== null} confirm={saveConfirm} />
          </>
        }
      />
      {/* Keyed by the post: the router reuses this component when a link goes from one post to another, and
          the vote control's optimistic vote and queue, the thread's and the forms' state belong to one post. */}
      {/* The byline's names and the thread's authors open hover cards, kept per person and this community. */}
      <NameCardsProvider community={post.community.handle}>
        <main key={post.id} className="pb-page post-page" data-state={withheld ?? 'visible'}>
          <article className="post" aria-labelledby={withheld ? undefined : 'post-title'}>
            {/* The feed row's meta line (PostMeta), the age included: the exact time is the rail's Posted. */}
            <PostMeta
              post={post}
              hrefs={{ community: communityPath(post.community), author: userPath(post.author) }}
              badges={badgeLabels}
              postedBy={t('posts', 'meta.postedBy')}
              locale={locale}
              communityAvatarSrc={data.avatars.community.src}
              communityInitial={data.avatars.community.initial}
              author={withheldAuthor ? null : data.avatars.author}
              marker={post.saved === true && <SavedMarker label={t('saves', 'action.saved')} confirm={saveConfirm.mark?.saved === true} />}
            />
            {body}
            {error && (
              <Notice tone="danger" role="alert" className="post-error">
                {refusalText(t, error)}
              </Notice>
            )}
            {moderator && post.removed && !post.deleted && (
              <Notice tone="warning" className="post-hint">
                {t('posts', 'removed.banner')}
              </Notice>
            )}
            <PostPills
              post={post}
              // A refusal throws, which puts the arrows and the score back.
              onVote={async (value) => {
                const result = await castVoteFn({ data: { target: { kind: 'post', id: post.id }, value } });
                if (!result.ok) throw new Error(result.reason);
                // The feeds lay it over a read that was already on its way (index/-feed/votes.ts).
                acknowledgeVote(post.id, result.value, result.tally);
              }}
              voteDisabled={viewerId === null || withheld !== null}
              share={!withheld}
            />
            <PostMenuFallback post={post} actions={actions} withheld={withheld !== null} saveBack={here} />
            {((isAuthor && post.deleted && !post.removed) || modForms.length > 0) && (
              <div className="post-manage">
                {isAuthor && post.deleted && !post.removed && (
                  <Group className="post-own" aria-label={t('posts', 'action.you')}>
                    <ActionForm action={back} intent="restore" label={t('posts', 'action.restore')} />
                  </Group>
                )}
                {actions && (
                  <>
                    <PostModerate {...actions} />
                    <ModMenu items={modForms} onOpen={modDialog.open} />
                  </>
                )}
              </div>
            )}
          </article>
          {/* Lane D's thread: sent and mounted only while data.threadVisible (the gate shows the post and no moderator removed it). The div keeps the #comments anchor. */}
          {data.threadVisible && data.thread ? (
            <ThreadSection data={data.thread} heading={countLabel} />
          ) : (
            <div id="comments" className="post-thread" data-slot="thread" />
          )}
        </main>
      </NameCardsProvider>
      <PostAside {...aside} moderation={<ModRailPanel items={modForms} onOpen={modDialog.open} />} />
      <ModDialogs forms={modForms} shown={modDialog.shown} onClose={modDialog.close} />
    </>
  );
}
