import type { CommunityStanding } from '@feddit-core/core/communities/standing';
import { isImageContentType } from '@feddit-core/core/media/image-src';
import type { ImageContent } from '@feddit-core/core/media/image-src';
import type { ProxyOptions } from '@feddit-core/core/media/proxy-url';
import type { ActorRef, PostView } from '@feddit-core/schema/views';
import { avatarInitial } from '@feddit-core/ui/components/avatar-initial.ts';
import { communityName } from '@feddit-core/ui/components/handle';

/**
 * One post of a page: the view, the picture the card may load and the community's avatar (both already
 * through the proxy rule), and the initial the avatar shows without a picture.
 */
export type FeedItem = {
  post: PostView;
  thumbnailSrc: string | null;
  /** An image post's own picture, where `thumbnailSrc` is another address (a smaller copy). */
  pictureSrc?: string;
  communityAvatarSrc: string | null;
  communityInitial: string;
  /** The viewer's standing with the post's community, for the row's Join (standings.ts); absent signed out. */
  standing?: CommunityStanding;
};

/** The address up to the host, or null when it is not an absolute one. */
function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

type ImageOf = (url: string | null, content: ImageContent, options?: ProxyOptions) => string | null;

/** What a row draws for its community, a post's or a comment's: the picture, asked for with the avatar mark, and the initial it shows without one. */
export const communityPicture = (community: ActorRef, iconUrl: string | null, image: ImageOf) => ({
  communityAvatarSrc: image(iconUrl, { kind: 'actor', id: community.id, apId: community.apId }, { avatar: true }),
  communityInitial: avatarInitial(communityName(community), '?'),
});

/**
 * A post for the page data. The card draws `thumbnailSrc` and the community's avatar (`image` is the
 * renderer's resolver: own-origin path, signed proxy URL or null), so no picture address goes into
 * the page. An image post's `url` is the picture itself and is cut to its origin: the card still
 * marks the post as an image and prints the host it already prints for any link, and the
 * remote path and query stay on the server. The initial is worked out here, on the server, from
 * the name the row shows (avatar-initial.ts says why not in the browser). The avatar is
 * asked for with the avatar mark, so the proxy serves a small copy or refuses a large picture
 * (the row then shows the initial); the thumbnail never is. An image post whose thumbnail is another address sends its
 * own picture's as well (`pictureSrc`), for the viewer: the proxy has no sizes to offer, so that is the original.
 *
 * `pinned` is whether the row shows Pinned, as `featured` in the page's copy: where the list itself pins (Home and
 * Local a site pin). Left out, it is the post's pin in its community, as a community page and every other list show.
 */
export function feedItem(post: PostView, image: ImageOf, pinned = post.featured): FeedItem {
  const isImage = isImageContentType(post.urlContentType);
  const content: ImageContent = { kind: 'post', id: post.id, apId: post.apId };
  const pictureSrc = isImage && post.thumbnailUrl && post.thumbnailUrl !== post.url ? image(post.url, content) : null;
  return {
    post: {
      ...post,
      thumbnailUrl: null,
      authorIconUrl: null,
      communityIconUrl: null,
      url: isImage && post.url ? originOf(post.url) : post.url,
      featured: pinned,
    },
    thumbnailSrc: image(post.thumbnailUrl ?? (isImage ? post.url : null), content),
    ...(pictureSrc && { pictureSrc }),
    ...communityPicture(post.community, post.communityIconUrl, image),
  };
}
