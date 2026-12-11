import { listCommunities } from '@feddit-core/core/directory/read';
import { defaultQuery, maxPage, pageSize } from '@feddit-core/core/directory/input';
import { CommunityListing, DirectoryQuery } from '@feddit-core/schema/api/communities';
import { Page } from '@feddit-core/schema/api/wire';
import { type } from 'arktype';
import { decodeCursor, pageLimit, pageOf } from '../list.ts';
import { defineOperation } from '../operation.ts';
import { present, readSite, viewerOf } from './_read-site.ts';

/** How many rows of the directory's order earlier pages took. */
const Cursor = type({ offset: 'number.integer >= 0' });

export const operation = defineOperation({
  method: 'GET',
  path: '/communities',
  scope: 'read',
  summary: 'The community directory: every community this server knows, with its search and orders (at most its 500 rows).',
  query: DirectoryQuery,
  response: Page(CommunityListing),
  handle: async ({ query, caller }) => {
    // The directory pages by offset, 25 rows a page to its 20th; a page of `limit` rows reads the pages it spans.
    // No age declaration reaches the API (core reads it only with a browser session), so NSFW communities stay hidden.
    const viewer = { ...viewerOf(caller), declared: false };
    const limit = pageLimit(query);
    const offset = decodeCursor(Cursor, query.cursor)?.offset ?? 0;
    const asked = {
      scope: query.scope ?? defaultQuery.scope,
      sort: query.sort ?? defaultQuery.sort,
      nsfw: 'hide',
      q: query.q?.trim() ?? '',
    } as const;
    const rows = [];
    let skip = offset % pageSize;
    for (let page = Math.floor(offset / pageSize) + 1; page <= maxPage && rows.length <= limit; page++) {
      const directory = await listCommunities({ ...asked, page }, viewer);
      rows.push(...directory.rows.slice(skip));
      skip = 0;
      if (!directory.hasNext) break;
    }
    const site = await readSite();
    const items = rows.map((row) =>
      present({
        ...site.community(row.actor),
        excerpt: row.excerpt ?? undefined,
        sensitive: row.sensitive,
        nsfl: row.nsfl,
        subscribers: row.subscribers,
        activeAuthors: row.active,
        refreshedAt: row.refreshedAt ?? undefined,
      }),
    );
    return pageOf(items, limit, () => ({ offset: offset + limit }));
  },
});
