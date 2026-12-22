import { readCommunityAside } from '@feddit-core/core/communities/aside';
import type { PostPage, Viewer } from '@feddit-core/core/posts/read';
import type { MarkdownRenderer } from '../../server/markdown.ts';
import { plainAbout } from '../-cards/cards.ts';
import { communityDetails } from '../c/-details.ts';

/**
 * What the aside beside a post, or beside its comments' pages, says of the community it is in, for the pages' loaders: what core
 * hands over for this viewer (communities/aside.ts), its description as a hover card's plain text and the rest as the
 * community's own page has it. Null when the community went since the post was read: the page is then not there either.
 */
export async function postCommunity(
  page: PostPage,
  viewer: Viewer,
  { renderer, locale }: { renderer: Pick<MarkdownRenderer, 'render' | 'sanitize' | 'image'>; locale: string },
) {
  const community = await readCommunityAside(page, viewer);
  if (!community) return null;
  const { actor } = community;
  if (community.blocked) return { blocked: true as const, actor };
  const content = { kind: 'actor', id: actor.id, apId: actor.apId } as const;
  return {
    blocked: false as const,
    actor,
    icon: renderer.image(community.iconUrl, content, { avatar: true }),
    about: plainAbout(community.about, content, renderer),
    /** The viewer's subscription, or null for one banned from the community, who gets no Join. */
    follow: community.follow,
    signedIn: viewer !== null,
    indexable: community.indexable,
    ...communityDetails(community, { renderer, locale, now: new Date() }),
  };
}

export type PostCommunity = NonNullable<Awaited<ReturnType<typeof postCommunity>>>;
