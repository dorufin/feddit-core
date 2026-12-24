import { readCrossPosts } from '@feddit-core/core/cross-posts/read';
import { Post } from '@feddit-core/schema/api/posts';
import { Id, listQuery, nsfwQuery, Page } from '@feddit-core/schema/api/wire';
import { type } from 'arktype';
import { decodeCursor, pageLimit, pageOf } from '../list.ts';
import { defineOperation } from '../operation.ts';
import { refuse } from '../problem.ts';
import { nsfwOf, readSite, viewerOf } from './_read-site.ts';

/** Where the last page ended in the list core reads whole. */
const Cursor = type({ at: 'number.integer >= 0' });

export const operation = defineOperation({
  method: 'GET',
  path: '/posts/{id}/cross-posts',
  scope: 'read',
  summary:
    "The other discussions of a post's link that the feeds would show the account: one post for each other community, most comments first, among the newest 50 posts of the link. As many as the post's crossPostCount. Flagged posts only with nsfw=true and the account's 16+ declaration.",
  params: type({ '+': 'reject', id: Id }),
  query: type({ '+': 'reject', ...listQuery, ...nsfwQuery }),
  response: Page(Post),
  handle: async ({ params, query, caller }) => {
    const start = decodeCursor(Cursor, query.cursor)?.at ?? 0;
    const found = await readCrossPosts(params.id, viewerOf(caller), { nsfw: nsfwOf(query) });
    if (!found) return refuse('target.not_found');
    const site = await readSite();
    const limit = pageLimit(query);
    return pageOf(found.others.slice(start, start + limit + 1).map(site.post), limit, () => ({ at: start + limit }));
  },
});
