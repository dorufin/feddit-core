---
title: Pagination
description: How list endpoints page through results with cursors.
sidebar:
  order: 6
---

:::note
This arrives in the next release of feddit-core.
:::

Most operations that return a list answer one page at a time: each one that does takes `cursor` and answers `nextCursor`. The [API reference](/api/reference/) shows which operations do.

## The query

| Parameter | Default | Meaning                                                                                 |
| --------- | ------- | --------------------------------------------------------------------------------------- |
| `limit`   | `25`    | How many items a page holds: a whole number from 1 to 50.                               |
| `cursor`  | none    | Where the page starts: the `nextCursor` of the page before. Leave it out for the first. |

A `limit` outside 1 to 50 answers `422` with `query.limit` in `errors`, for example `must be at most 50`.

Some paged operations take `cursor` but no `limit`, and choose the page size themselves: comment threads and the site-wide report queue. A few short lists are not paged and answer whole, such as the image blocklist, which holds the latest 500 entries.

## The answer

The last page of an empty list:

```json
{
  "items": [],
  "nextCursor": null
}
```

- `items` holds up to `limit` items, each shaped as the operation's reference says.
- `nextCursor` is the cursor for the next page, or `null` on the last page.

A few pages hold more beside these two keys: a comment's page also holds the post it is under, and a page of notifications holds the unread counts. Each operation's reference says so.

## Paging through a list

1. Ask for the first page without `cursor`.
2. While `nextCursor` is not `null`, ask again with `cursor` set to it, and with the same other query parameters.
3. Stop when `nextCursor` is `null`.

A page may hold fewer items than `limit`; only `nextCursor` says whether more follow.

## Pinned posts on the first page

The first page of `GET /api/v1/feeds/{feed}` (for `all` and `local`) and of `GET /api/v1/communities/{id}/posts` starts with up to 5 pinned posts, newest first, under every sort. They come on top of `limit`, so that page can hold up to `limit` plus 5 items. Later pages leave them out, so each post is listed once. A pin made or taken off while you page through can make one post appear twice or not at all, as any change while paging can. See [Pinned posts](/api/moderation-and-admin/#pinned-posts).

## Cursors

- A cursor is opaque. Do not build one, change one or read meaning into it: its contents may change between versions of feddit-core.
- A cursor is at most 512 characters.
- A cursor that is not one the operation gave answers `422`, with `query.cursor` and the message `must be a cursor from an earlier page`.
- Every page counts against the [request budget](/api/rate-limits/). Ask only for the pages you need.
