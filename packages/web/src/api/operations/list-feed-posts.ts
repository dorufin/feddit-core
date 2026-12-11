import { defaultPeriod, defaultSort } from '@feddit-core/core/feeds/input';
import { readFeedSnapshot } from '@feddit-core/core/feeds/read';
import { FeedParams, FeedQuery } from '@feddit-core/schema/api/feeds';
import { Post } from '@feddit-core/schema/api/posts';
import { Page } from '@feddit-core/schema/api/wire';
import { pageLimit } from '../list.ts';
import { defineOperation } from '../operation.ts';
import { coreCursor, nextCursor, nsfwOf, readSite, viewerOf } from './_read-site.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/feeds/{feed}',
  scope: 'read',
  summary:
    "A feed's posts as the website lists them to the account: home (its followed communities), all, local or popular. Flagged posts only with nsfw=true and the account's 16+ declaration.",
  params: FeedParams,
  query: FeedQuery,
  response: Page(Post),
  handle: async ({ params, query, caller }) => {
    const page = await readFeedSnapshot(
      {
        feed: params.feed === 'home' ? 'subscribed' : params.feed,
        sort: query.sort ?? defaultSort,
        period: query.period ?? defaultPeriod,
        cursor: coreCursor(query.cursor),
        limit: pageLimit(query),
        nsfw: nsfwOf(query),
      },
      viewerOf(caller),
    );
    const site = await readSite();
    return { items: page.items.map(site.post), nextCursor: nextCursor(page.next) };
  },
});
