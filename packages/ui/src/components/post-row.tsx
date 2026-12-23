import type { PostView } from '@feddit-core/schema/views';
import { AuthorLink, type ResolvedAvatar } from './author-link.tsx';
import { Badge as MuxBadge } from '@muxui/react';
import { useId, useState, type ComponentType, type MouseEvent, type ReactNode } from 'react';
import type { PictureViewerLabels, PictureViewerProps } from '../picture-viewer/picture-viewer.tsx';
import { Badge, type BadgeLabels } from './badge.tsx';
import { useHydrated } from '../composer/use-hydrated.ts';
import { Button } from './button.tsx';
import { ButtonLink } from './button-link.tsx';
import { CommunityLink } from './community-link.tsx';
import { BidiText, neutraliseBidi } from './handle.tsx';
import { IconButton } from './icon-button.tsx';
import { CollapseIcon, CommentsIcon, ExpandIcon, ExternalLinkIcon, ImageIcon, LinkIcon, TextIcon } from './icons.tsx';
import { Image } from './image.tsx';
import { Link } from './link.tsx';
import { LinkPreview } from './link-preview.tsx';
import { NsfwCover, type NsfwCoverLabels } from './nsfw-cover.tsx';
import { rowPress } from './row-press.ts';
import { ShareMenu, type ShareChoices } from './share-menu.tsx';
import { Text } from './text.tsx';
import { Time } from './time.tsx';
import { VoteControl, type Vote, type VoteControlLabels } from './vote-control.tsx';

export type Density = 'card' | 'compact';

/** What a row's Share menu offers, and the menu's name. */
export type RowShare = ShareChoices & { name: string };

export interface PostRowLabels {
  vote: VoteControlLabels;
  /**
   * The vote group's name for one post, from its title as the row shows it: "Vote on <title>".
   * Without it the group is named "<vote.group>: <title>".
   */
  voteOn?: (title: string) => string;
  /** Flags in the meta line. */
  pinned: string;
  locked: string;
  nsfw: string;
  nsfl: string;
  /** The title of a removed or deleted post. */
  removed: string;
  deleted: string;
  /** The comments link's name: "148 comments", "1 comment" (it shows the number alone). */
  comments: (count: number) => string;
  share: string;
  /** Covers a sensitive post's media again once it was shown. */
  hide: string;
  cover: NsfwCoverLabels;
  /** Compact's expand toggle, named for what it does: open or close the post's picture or text, or nothing to open. */
  expand: { showPicture: string; hidePicture: string; showText: string; hideText: string; none: string };
  /** An image post's picture as the way to its viewer, "View picture: <title>", and the viewer's own buttons. */
  picture: PictureViewerLabels & { view: (title: string) => string };
}

export interface PostRowHrefs {
  post: string;
  community: string;
}

/** A sensitive post's cover, as the page decides it (the age declaration and the community's gate are the page's). */
export interface PostRowCover {
  /** The viewer may reveal it; otherwise Show is disabled. Default true: today's feeds send only what the viewer may see. */
  eligible?: boolean;
  /** Shown from the start (a remembered "show always"). Without `onRevealedChange` the row keeps its own state from here. */
  revealed?: boolean;
  /** Takes the reveal over: the page sets `revealed` (or asks first). */
  onRevealedChange?: (revealed: boolean) => void;
  /** A reveal is in flight. */
  pending?: boolean;
}

export interface PostRowProps {
  post: PostView;
  density: Density;
  hrefs: PostRowHrefs;
  labels: PostRowLabels;
  locale: string;
  /**
   * Where the thumbnail loads from, resolved by the page with the renderer's `image()` helper
   * (web/src/server/markdown.ts): this instance's own URL, the signed proxy path for a remote
   * image, or null (none, or it must not load). The row never reads `post.thumbnailUrl`, since
   * a raw remote URL would hand the viewer's address to that host.
   */
  thumbnailSrc: string | null;
  /**
   * Where an image post's own picture loads from, resolved as `thumbnailSrc` is, when that is a smaller copy of it: the
   * viewer shows it. Left out, the viewer has the thumbnail's picture alone.
   */
  pictureSrc?: string | undefined;
  /**
   * Where the community's icon loads from, resolved by the page as `thumbnailSrc` is, with `image()`
   * for the community as content (`{ kind: 'actor', id, apId }`); null shows the initial. The row never
   * reads `post.communityIconUrl`.
   */
  communityAvatarSrc: string | null;
  /** What the avatar shows without a picture: `avatarInitial()` of the community's name, worked out on the server. */
  communityInitial: string;
  /** Called with the viewer's new vote; see VoteControl. Without it the arrows still respond but save nothing. */
  onVote?: (value: Vote) => void | Promise<void>;
  /** The viewer cannot vote on this post. */
  voteDisabled?: boolean;
  /** Shows Share when given, whose menu has these: `name` is the menu's, with the post in it. */
  share?: RowShare;
  /** More controls at the end of the action row (a Saved row's Unsave). */
  actions?: ReactNode;
  /** The row's menu, in its top right corner at the meta line's end. */
  corner?: ReactNode;
  /** Join, before `corner`, on a row whose community the viewer has not joined. */
  join?: ReactNode;
  /** The viewer's Saved marker (saved-marker.tsx) in the meta line, after the age. */
  savedMarker?: ReactNode;
  cover?: PostRowCover;
  /** The heading level of the title: 2 under a page's h1 (the default), 3 under an h2. */
  headingLevel?: 2 | 3 | 4;
  /** The clock for ages, so a test or a story can fix it. */
  now?: Date;
}

/**
 * The line both a row and a post's own page draw: the community, whoever posted it, the age, then what follows the age.
 * A row's has a dot between its parts. With `by` it reads as a sentence, and only what follows the age is dotted.
 */
function MetaLine({
  community,
  by,
  publishedAt,
  locale,
  now,
  marker,
  children,
}: {
  community: ReactNode;
  by?: ReactNode;
  publishedAt: string;
  locale: string;
  now?: Date | undefined;
  /** Right after the age: the viewer's Saved marker (saved-marker.tsx), if they have the post saved. */
  marker?: ReactNode;
  /** At the line's end: a row's flags. */
  children?: ReactNode;
}) {
  return (
    <Text as="div" size="sm" color="muted" className="pb-post__meta">
      {by && community}
      {by && <span className="pb-post__by">{by}</span>}
      <div className="pb-meta-line">
        {!by && <span className="pb-meta-part">{community}</span>}
        <span className="pb-meta-part">
          <Time iso={publishedAt} locale={locale} now={now} />
          {!marker && children}
        </span>
        {marker && (
          <span className="pb-meta-part">
            {marker}
            {children}
          </span>
        )}
      </div>
    </Text>
  );
}

export interface PostMetaProps {
  post: Pick<PostView, 'id' | 'community' | 'author' | 'authorBadge' | 'publishedAt'>;
  hrefs: { community: string; author: string };
  badges: BadgeLabels;
  /** Between the community and the author: "posted by". */
  postedBy: string;
  locale: string;
  /** The community's icon and the initial it shows without one, as PostRow's. */
  communityAvatarSrc: string | null;
  communityInitial: string;
  /**
   * The author's avatar, resolved by the page as the community's is, and the initial it shows without one; null leaves
   * out an author withheld from this reader.
   */
  author: ResolvedAvatar | null;
  now?: Date | undefined;
  /** Right after the age: the viewer's Saved marker (saved-marker.tsx), if they have the post saved. */
  marker?: ReactNode;
}

/**
 * The byline on a post's own page, as a sentence: the community's avatar and name with its site, "posted by" the author with their
 * badge, and the post's age (its exact date in the title and read after it), each name opening its hover card. A row says less (PostRow).
 */
export function PostMeta({
  post,
  hrefs,
  badges,
  postedBy,
  locale,
  communityAvatarSrc,
  communityInitial,
  author,
  now,
  marker,
}: PostMetaProps) {
  return (
    <MetaLine
      community={
        <CommunityLink community={post.community} href={hrefs.community} avatarSrc={communityAvatarSrc} initial={communityInitial} />
      }
      by={
        author && (
          <>
            <span className="pb-post__posted">{postedBy}</span>
            <AuthorLink
              author={post.author}
              href={hrefs.author}
              avatar={author}
              card={{ post: post.id, community: post.community.handle, moderator: post.authorBadge === 'moderator' }}
            />
            {post.authorBadge && <Badge kind={post.authorBadge} labels={badges} />}
          </>
        )
      }
      publishedAt={post.publishedAt}
      locale={locale}
      now={now}
      marker={marker}
    />
  );
}

type Kind = 'text' | 'link' | 'image';

// The viewer's code comes when a reader is about to open a picture, not with the feed.
const loadViewer = () => import('../picture-viewer/picture-viewer.tsx');
const readyViewer = () => void loadViewer().catch(() => undefined);

const titleLink = (inRow: Element) => inRow.closest('.pb-post')?.querySelector<HTMLAnchorElement>('.pb-post__title a');

const kindOf = (post: PostView): Kind => (post.url === null ? 'text' : post.urlContentType?.startsWith('image/') ? 'image' : 'link');

/** "example.com" for https://www.example.com/a; null when the link does not parse. */
function domainOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/**
 * One post in a feed, in Card or Compact. Both have a corner at the meta line's end (Join, then `corner`, the row's
 * menu); `actions` end the action row. The meta line names the community and gives the age; who posted is on the
 * post's own page. Card: the meta line (with the flags after the age), the title, the media (a picture, or a link
 * line with its picture beside it, or a text post's excerpt) and the action row (vote, comments, Share). Compact: a
 * 4:3 tile at the start (the picture, or the Text or Link glyph, a link's domain on it), then in a column of their
 * own beside it the meta line, the title (wrapping whole) and a quiet action row led by the expand toggle. On a
 * phone Compact's row has no Share: the page puts it in the row's menu. The expand toggle opens the post's picture
 * or excerpt under the row; nothing is fetched until it opens. The vote keeps its
 * place in the tree in both, so switching never remounts it (an optimistic vote stays). A press on the row's own
 * space opens the post through its title link, so text stays selectable and the title is the one way in for the
 * keyboard. An image post's picture opens in the viewer (picture-viewer.tsx) on a plain press, once the page has
 * hydrated; until then, without scripts and with a modifier key it is a link to the post. A sensitive post's media
 * and excerpt sit under an NsfwCover until shown (Compact's tile under Classic's small cover). The server decides what
 * a viewer receives; this only renders it.
 */
export function PostRow({
  post,
  density,
  hrefs,
  labels,
  locale,
  thumbnailSrc,
  pictureSrc,
  communityAvatarSrc,
  communityInitial,
  onVote,
  voteDisabled,
  share,
  actions,
  corner,
  join,
  savedMarker,
  cover = {},
  headingLevel = 2,
  now,
}: PostRowProps) {
  const [ownRevealed, setOwnRevealed] = useState(cover.revealed ?? false);
  const [expanded, setExpanded] = useState(false);
  const hydrated = useHydrated();
  const [viewer, setViewer] = useState<{ View: ComponentType<PictureViewerProps>; link: HTMLAnchorElement } | null>(null);
  const revealed = cover.onRevealedChange ? (cover.revealed ?? false) : ownRevealed;
  const setRevealed = cover.onRevealedChange ?? setOwnRevealed;
  const kind = kindOf(post);
  const sensitive = post.sensitive || post.nsfl;
  const gone = post.removed || post.deleted;
  const domain = post.url && !gone ? domainOf(post.url) : null;
  const picture = gone ? null : thumbnailSrc;
  const title = post.removed ? labels.removed : post.deleted ? labels.deleted : post.title;
  const titleId = useId();
  const openId = useId();
  const card = density === 'card';
  const compact = !card;
  const excerpt = kind === 'text' && !gone ? post.excerpt : null;
  // What Compact's expand toggle opens: an image post's picture, or a text post's excerpt; a link has nothing.
  const opens = kind === 'image' && picture ? 'picture' : excerpt ? 'text' : null;
  const media = card ? cardMedia() : null;
  const hidden = sensitive && !revealed && (card ? media !== null : picture !== null || opens !== null);

  /** Opens the picture in the viewer. A picture not there yet, or a viewer that does not load, opens the post. */
  function view(event: MouseEvent<HTMLAnchorElement>) {
    const link = event.currentTarget;
    const image = link.querySelector('img');
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !image?.complete || image.naturalWidth === 0) return;
    event.preventDefault();
    if (!viewer)
      loadViewer().then(
        ({ default: View }) => setViewer({ View, link }),
        () => titleLink(link)?.click(),
      );
  }

  // A second way in for pointer users: out of the tab order and hidden from assistive technology, which reach the post
  // (or its link) by the title and the link line. An image post's opens the viewer instead, so everyone can reach it.
  function thumbProps() {
    return kind === 'image' && picture && hydrated
      ? {
          'aria-label': labels.picture.view(neutraliseBidi(title)),
          'aria-haspopup': 'dialog' as const,
          onClick: view,
          onPointerEnter: readyViewer,
          onPointerDown: readyViewer,
          onFocus: readyViewer,
        }
      : { tabIndex: -1, 'aria-hidden': true };
  }

  function thumbnail(href: string, fit: 'cover' | 'contain' = 'cover') {
    return (
      // A link post's picture opens its address in a new tab, as its domain does.
      <Link
        className="pb-post__thumb"
        href={href}
        {...(kind === 'link' && href === post.url && { target: '_blank', rel: 'noopener noreferrer nofollow ugc' })}
        {...thumbProps()}
      >
        <Image src={picture!} alt="" loading="lazy" decoding="async" fit={fit} className="pb-post__picture" />
      </Link>
    );
  }

  function excerptText() {
    return (
      <Text as="p" size="sm" className="pb-post__excerpt">
        {excerpt}
      </Text>
    );
  }

  function cardMedia() {
    const wide = kind === 'image' && picture;
    if (!excerpt && !picture && !domain) return null;
    return (
      <>
        {excerpt && excerptText()}
        {picture && (
          <div className={wide ? 'pb-post__media' : 'pb-post__aside'}>
            {thumbnail(kind === 'link' ? post.url! : hrefs.post, wide ? 'contain' : 'cover')}
          </div>
        )}
        {domain && !wide && <LinkPreview className="pb-post__link" href={post.url} domain={domain} />}
      </>
    );
  }

  /**
   * Compact's tile: the picture, or the post kind's glyph on the thumbnail's own fill; a link's domain on it. A
   * sensitive post's picture sits under Classic's cover, at the tile's size, with its Show.
   */
  function tile() {
    // Beside the picture's link rather than in it, so it keeps Mux's own colours (forced colours too); hidden from
    // assistive technology with the tile, as the title names the domain.
    const badge = kind === 'link' && domain && !(sensitive && picture && !revealed) && (
      <MuxBadge variant="solid" tone="neutral" icon={<ExternalLinkIcon />} className="pb-post__tile-domain" aria-hidden="true">
        <bdi dir="ltr">{neutraliseBidi(domain)}</bdi>
      </MuxBadge>
    );
    return (
      <>
        {tileCover()}
        {badge}
      </>
    );
  }

  function tileCover() {
    if (sensitive && picture)
      return (
        <NsfwCover
          size="thumb"
          revealed={revealed}
          onReveal={() => setRevealed(true)}
          eligible={cover.eligible ?? true}
          pending={cover.pending}
          labels={labels.cover}
        >
          {tileLink()}
        </NsfwCover>
      );
    return tileLink();
  }

  function tileLink() {
    const Glyph = kind === 'link' ? LinkIcon : kind === 'image' ? ImageIcon : TextIcon;
    return (
      <Link className="pb-post__thumb" href={hrefs.post} {...thumbProps()}>
        {picture ? (
          <Image src={picture} alt="" loading="lazy" decoding="async" fit="cover" className="pb-post__picture" />
        ) : (
          <Text size="md" color="muted" className="pb-post__glyph">
            <Glyph />
          </Text>
        )}
      </Link>
    );
  }

  /** What the expand toggle opened, Card's picture block or the excerpt, under the cover while it is concealed. */
  function opened() {
    const content = opens === 'picture' ? <div className="pb-post__media">{thumbnail(hrefs.post, 'contain')}</div> : excerptText();
    if (!sensitive) return content;
    return (
      <NsfwCover
        className="pb-post__concealed"
        revealed={revealed}
        onReveal={() => setRevealed(true)}
        eligible={cover.eligible ?? true}
        pending={cover.pending}
        labels={labels.cover}
      >
        {content}
      </NsfwCover>
    );
  }

  const flags = (post.featured || post.locked || post.sensitive || post.nsfl) && (
    <span className="pb-post__flags">
      {post.featured && <Badge kind="pinned">{labels.pinned}</Badge>}
      {post.locked && <Badge kind="locked">{labels.locked}</Badge>}
      {post.sensitive && <Badge kind="nsfw">{labels.nsfw}</Badge>}
      {post.nsfl && <Badge kind="nsfl">{labels.nsfl}</Badge>}
    </span>
  );

  const open = (event: MouseEvent<HTMLElement>) => {
    if (!rowPress(event)) return;
    titleLink(event.currentTarget)?.dispatchEvent(
      new window.MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
      }),
    );
  };

  const comments = new Intl.NumberFormat(locale).format(post.counts.comments);
  const expandLabel =
    opens === null
      ? labels.expand.none
      : opens === 'picture'
        ? expanded
          ? labels.expand.hidePicture
          : labels.expand.showPicture
        : expanded
          ? labels.expand.hideText
          : labels.expand.showText;

  // Both densities render the same slots in the same order (a density's own parts are `false` in the other), so
  // the vote, Join and the row's menu keep their place in the tree when the view changes.
  return (
    // The row's press is a pointer shortcut to its title link, which the keyboard reaches itself.
    <article
      aria-labelledby={titleId}
      className="pb-post"
      data-density={density}
      data-kind={kind}
      data-picture={picture ? true : undefined}
      data-pinned={post.featured || undefined}
      data-sensitive={sensitive || undefined}
      data-hidden={hidden || undefined}
      onClick={open}
    >
      {compact && <div className="pb-post__tile">{tile()}</div>}
      <MetaLine
        community={
          <CommunityLink community={post.community} href={hrefs.community} avatarSrc={communityAvatarSrc} initial={communityInitial} />
        }
        publishedAt={post.publishedAt}
        locale={locale}
        now={now}
        marker={savedMarker}
      >
        {flags}
      </MetaLine>
      {(join || corner) && (
        // The corner, after the meta line in the page order and at its end in both views: Join, then the row's menu.
        <div className="pb-post__corner">
          {join}
          {corner}
        </div>
      )}

      <div className="pb-post__body">
        <Text as={`h${headingLevel}`} id={titleId} variant="label" size="md" className="pb-post__title">
          <Link className="pb-link-quiet" href={hrefs.post}>
            {/* A title from another server is isolated, its directional controls removed. */}
            <BidiText text={title} />
          </Link>
          {compact && domain && kind === 'link' && (
            // The tile's domain is hidden from assistive technology with the tile, so the title says it.
            <Text size="xs" className="pb-post__domain pb-sr">
              {/* The domain comes from the post's link: isolated and left to right, like a handle's host. */}
              <bdi dir="ltr">({neutraliseBidi(domain)})</bdi>
            </Text>
          )}
        </Text>
        {media &&
          (sensitive ? (
            <NsfwCover
              className="pb-post__concealed"
              revealed={revealed}
              onReveal={() => setRevealed(true)}
              eligible={cover.eligible ?? true}
              pending={cover.pending}
              labels={labels.cover}
            >
              {media}
            </NsfwCover>
          ) : (
            media
          ))}
      </div>

      <div className="pb-post__actions">
        {compact && (
          // A script's action: disabled until the page has hydrated (and so without scripts), and for good where
          // there is nothing to open, so the vote keeps its place in every row.
          <IconButton
            variant="ghost"
            size="sm"
            className="pb-post__expand"
            aria-label={expandLabel}
            aria-expanded={opens ? expanded : undefined}
            aria-controls={opens ? openId : undefined}
            disabled={!opens || !hydrated}
            onActivate={() => setExpanded((was) => !was)}
          >
            {expanded ? <CollapseIcon /> : <ExpandIcon />}
          </IconButton>
        )}
        <VoteControl
          className="pb-post__vote"
          orientation="horizontal"
          variant="pill"
          score={post.counts.upvotes - post.counts.downvotes}
          myVote={post.myVote}
          onVote={onVote}
          disabled={voteDisabled}
          labels={labels.vote}
          // Named as the title is shown: its directional controls as the replacement mark, as the inbox's names are.
          label={labels.voteOn ? labels.voteOn(neutraliseBidi(title)) : `${labels.vote.group}: ${neutraliseBidi(title)}`}
          locale={locale}
        />
        <ButtonLink
          href={hrefs.post}
          variant={card ? 'neutral' : 'ghost'}
          size="sm"
          className="pb-post__action pb-post__comments"
          aria-label={labels.comments(post.counts.comments)}
        >
          <CommentsIcon />
          {/* Compact names the count in full where there is room ("148 comments"), the number alone on a phone. */}
          <span className={compact ? 'pb-post__action-short' : undefined}>{comments}</span>
          {compact && <span className="pb-post__action-label">{labels.comments(post.counts.comments)}</span>}
        </ButtonLink>
        {sensitive && revealed && (card ? media : opens) && (
          <Button variant="neutral" size="sm" className="pb-post__action" onActivate={() => setRevealed(false)}>
            {labels.hide}
          </Button>
        )}
        {share && (
          // A script's action: disabled until the page has hydrated, and gone without scripts (post-row.css).
          <ShareMenu
            label={labels.share}
            name={share.name}
            choices={share}
            variant={card ? 'neutral' : 'ghost'}
            disabled={!hydrated}
            className="pb-post__share"
            triggerClassName="pb-post__action"
          >
            <span className="pb-post__action-label">{labels.share}</span>
          </ShareMenu>
        )}
        {actions}
      </div>
      {viewer && (
        <viewer.View
          link={viewer.link}
          title={title}
          description={post.excerpt}
          src={pictureSrc}
          labels={labels.picture}
          // Through the row's own title link, so Back returns the reader to this row.
          onPost={() => titleLink(viewer.link)?.click()}
          onClosed={() => setViewer(null)}
        />
      )}
      {compact && (
        // Always in the page, so the toggle's aria-controls names it; empty until opened, so nothing loads before.
        <div id={openId} className="pb-post__open" hidden={!expanded}>
          {expanded && opens && opened()}
        </div>
      )}
    </article>
  );
}
