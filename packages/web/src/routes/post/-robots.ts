import type { PostCommunity } from './-community.ts';

/** `noindex` for a post's page and its comments' pages where the community keeps its posts out of search engines, as its own page does. */
export const communityRobots = (community: PostCommunity | undefined) =>
  community && !community.blocked && !community.indexable ? [{ name: 'robots', content: 'noindex' }] : [];
