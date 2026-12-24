import { readCrossPosts, readDiscussions } from '@feddit-core/core/cross-posts/read';
import type { Viewer } from '@feddit-core/core/posts/read';
import type { ActorRef, PostView } from '@feddit-core/schema/views';
import { avatarInitial } from '@feddit-core/ui/components/avatar-initial.ts';
import { actorName } from '@feddit-core/ui/components/handle';
import type { MarkdownRenderer } from '../../server/markdown.ts';

// Where else a post's link is discussed, for the button beside Share (also-button.tsx), its list in the page without
// scripts, and Create post's word that a community has the link already. Core decides what the reader may see. Server
// only: load.ts has the server functions the browser calls.

/** The most comments first; of two alike the newer. */
const byComments = (a: Discussion, b: Discussion) => b.comments - a.comments || Date.parse(b.publishedAt) - Date.parse(a.publishedAt);

/** One discussion of a link, as the list draws it. */
export interface Discussion {
  id: string;
  community: Pick<ActorRef, 'handle' | 'name' | 'displayName'>;
  /** The community's picture through the proxy rule, and the initial it shows without one. */
  picture: string | null;
  initial: string;
  author: string;
  publishedAt: string;
  comments: number;
  points: number;
}

const discussion = (
  { id, community, communityIconUrl, author, publishedAt, counts }: PostView,
  renderer: MarkdownRenderer,
): Discussion => ({
  id,
  community: { handle: community.handle, name: community.name, displayName: community.displayName },
  picture: renderer.image(communityIconUrl, { kind: 'actor', id: community.id, apId: community.apId }, { avatar: true }),
  initial: avatarInitial(actorName(community), '?'),
  author: actorName(author),
  publishedAt,
  comments: counts.comments,
  points: counts.upvotes - counts.downvotes,
});

/** Every discussion of the post's link the reader may see, the post itself among them; null for a post they cannot read. */
export async function discussionsOf(id: string, viewer: Viewer, renderer: MarkdownRenderer) {
  const found = await readCrossPosts(id, viewer);
  if (!found) return null;
  return { now: new Date().toISOString(), items: [found.post, ...found.others].map((view) => discussion(view, renderer)).sort(byComments) };
}

export type Discussions = NonNullable<Awaited<ReturnType<typeof discussionsOf>>>;

/** A post of a link that a community has already, by the community's id. */
export type Already = Record<string, Pick<Discussion, 'id' | 'community' | 'author' | 'publishedAt' | 'comments'>>;
export interface AlreadyThere {
  now: string;
  posts: Already;
}

/** The communities that have the link `url`, as the reader may see them. */
export async function alreadyThere(url: string, viewer: NonNullable<Viewer>): Promise<AlreadyThere> {
  const found = await readDiscussions(url, viewer);
  return {
    now: new Date().toISOString(),
    posts: Object.fromEntries(
      found.map(({ id, community: { id: at, handle, name, displayName }, author, publishedAt, counts }) => [
        at,
        { id, community: { handle, name, displayName }, author: actorName(author), publishedAt, comments: counts.comments },
      ]),
    ),
  };
}
