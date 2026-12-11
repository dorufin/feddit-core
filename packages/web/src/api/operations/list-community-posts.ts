import { defaultPeriod, defaultSort } from '@feddit-core/core/feeds/input';
import { readFeed } from '@feddit-core/core/feeds/read';
import { FeedQuery } from '@feddit-core/schema/api/feeds';
import { Post } from '@feddit-core/schema/api/posts';
import { Page } from '@feddit-core/schema/api/wire';
import { Uuid } from '@feddit-core/schema/ids';
import { type } from 'arktype';
import { pageLimit } from '../list.ts';
import { defineOperation } from '../operation.ts';
import { openCommunity } from './_read-communities.ts';
import { coreCursor, nextCursor, nsfwOf, readSite, viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/communities/{id}/posts',
  scope: 'read',
  summary:
    "A community's posts as its page lists them, in the feeds' sorts. A flagged community, or post, only with nsfw=true and the account's 16+ declaration.",
  params: type({ '+': 'reject', id: Uuid }),
  query: FeedQuery,
  response: Page(Post),
  handle: async ({ params, query, caller }) => {
    const viewer = viewerOf(caller);
    const nsfw = nsfwOf(query);
    await openCommunity(params.id, viewer, nsfw);
    const page = await readFeed(
      {
        feed: 'all',
        sort: query.sort ?? defaultSort,
        period: query.period ?? defaultPeriod,
        cursor: coreCursor(query.cursor),
        limit: pageLimit(query),
        scope: { communityId: params.id },
        nsfw,
      },
      viewer,
    );
    const site = await readSite();
    return { items: page.items.map(site.post), nextCursor: nextCursor(page.next) };
  },
});
