---
title: Changelog
description: Changes to the API, newest first.
sidebar:
  order: 9
---

:::note
This arrives in the next release of feddit-core.
:::

Changes to the API, newest first.

## Not yet released

The first version of the API, under `/api/v1`, with 113 operations.

- Off by default: a site admin turns it on with the **API** switch under **Kill switches**.
- Token authentication with the `Bearer` scheme. Members create and revoke tokens on the website, under **Settings**, **API tokens**. Tokens expire, carry scopes that narrow what they may do, and end when the owner changes or resets their password.
- Admin scopes for site admins, only on tokens created in a session that passed two-factor and with a current code from the authenticator app, lasting at most 90 days.
- `GET /api/v1/site`, the instance's name, description, software and sign-up state, and `GET /api/v1/openapi.json`, the OpenAPI 3.1 document of every operation, both without a token. `GET /api/v1/token`: the calling token and the account it acts for.
- Reading with the `read` scope, as an ordinary member sees the site: communities and their posts and moderators, feeds, posts and comment threads, people and their posts and comments, lookups by handle, the instances list and the public modlog. Flagged content only with `nsfw=true` and the account's 16+ declaration.
- Moderation under `/api/v1/mod`, with `mod:read` and `mod:write`: the report queue, removed content, community bans, the moderators' modlog, removing and restoring, locking, featuring, banning, and adding and removing moderators.
- Administration under `/api/v1/admin`, with the `admin:` scopes: the site-wide report queue, site bans, peers, invites and registration, site settings and kill switches, site pages, image scanning, and pinning posts to Home with `admin:pins`.
- Writing as a member: text and link posts, with link previews fetched by the server (`posts:write`), comments and replies (`comments:write`), votes (`votes:write`), reports (`reports:write`) and editing a community the account owns or moderates (`communities:write`).
- The account under `/api/v1/account`, with `account:read` and `account:write`: the account itself and its profile's text, follows, the communities it moderates, saved posts, followed threads, blocks, pins and notifications.
- `POST /api/v1/resolve`, looking up a community, person, post or comment on another server, with `read`.
- Errors as `application/problem+json` with reason codes, and field errors on `422`.
- A request budget per account and per address, a write budget per account, an allowance of 30 posts an hour per account, the website's own budgets for link previews, comments, reports and lookups shared with the API, a limit of 2 requests at once per account, a 5-second deadline for request bodies, and the `RateLimit-Policy`, `RateLimit` and `Retry-After` headers.
- Paged lists with `cursor`, and `limit` where the operation takes it. The first page of the `all` and `local` feeds and of a community's posts starts with up to 5 pinned posts beyond `limit`; posts carry `featured` (pinned in their community) and `featuredLocal` (pinned to Home).

The `media:write` scope, for uploads, is defined but not offered: no operation needs it yet, so no token can have it.
