import type { PostView } from '@feddit-core/schema/views';
import { showNsfw, type NsfwChoice } from '../communities/gate.ts';
import { db, type Queryable } from '../db/read.ts';
import { localInstance } from '../db/local-instance.ts';
import { posts } from '../db/tables/content.ts';
import { linkKey } from '../links/key.ts';
import { postViews, readPost, type Viewer } from '../posts/read.ts';
import { eq } from 'drizzle-orm';
import { discussionsOf } from './find.ts';

/**
 * A post and the other discussions of its link (find.ts), most comments first: as many as its count says (posts/read.ts).
 * Null for a post this viewer cannot read, which is then no way to learn where its link is. `nsfw` narrows the list as
 * it does a feed, and each of the others then says its own count too (the API's); without it (the website) the list holds
 * what the feeds would, each under its own cover, and none says a count.
 */
export async function readCrossPosts(
  id: string,
  viewer: Viewer,
  { nsfw: asked, q = db() }: { nsfw?: NsfwChoice; q?: Queryable } = {},
): Promise<{ post: PostView; others: PostView[] } | null> {
  const nsfw = asked ?? showNsfw;
  const page = await readPost(id, viewer, q, nsfw, nsfw);
  if (!page || page.gate !== 'none' || page.view.deleted || (page.view.removed && !page.moderator)) return null;
  const { view: post } = page;
  const [row] = post.crossPosts ? await q.select({ key: posts.linkKey }).from(posts).where(eq(posts.id, post.id)) : [];
  if (!row?.key) return { post, others: [] };
  const others = await discussionsOf(q, row.key, viewer, { nsfw, except: post.community.id });
  return { post, others: await postViews(others, viewer, q, asked ?? null) };
}

/** Where an address is discussed already, as the website shows the viewer: what Create post says before it is posted again. */
export async function readDiscussions(address: string, viewer: Viewer, q: Queryable = db()): Promise<PostView[]> {
  const key = linkKey(address, (await localInstance(q)).origin);
  return key === null ? [] : postViews(await discussionsOf(q, key, viewer, { nsfw: showNsfw }), viewer, q, null);
}
