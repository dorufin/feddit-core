---
title: Changelog
description: Changes to the API, newest first.
sidebar:
  order: 8
---

Changes to the API, newest first.

## Not yet released

The first version of the API, under `/api/v1`, with 70 operations.

- Off by default: a site admin turns it on with the **API** switch under **Kill switches**.
- Token authentication with the `Bearer` scheme. Members create and revoke tokens on the website, under **Settings**, **API tokens**. Tokens expire, carry scopes that narrow what they may do, and end when the owner changes or resets their password.
- Admin scopes for site admins, only on tokens created in a session that passed two-factor, lasting at most 90 days.
- `GET /api/v1/site`, the instance's name, description, software and sign-up state, and `GET /api/v1/openapi.json`, the OpenAPI 3.1 document of every operation, both without a token. `GET /api/v1/token`: the calling token and the account it acts for.
- Reading with the `read` scope, as an ordinary member sees the site: communities and their posts and moderators, feeds, posts and comment threads, people and their posts and comments, lookups by handle, the instances list and the public modlog. Flagged content only with `nsfw=true` and the account's 16+ declaration.
- Moderation under `/api/v1/mod`, with `mod:read` and `mod:write`: the report queue, removed content, community bans, the moderators' modlog, removing and restoring, locking, featuring, banning, and adding and removing moderators.
- Administration under `/api/v1/admin`, with the `admin:` scopes: the site-wide report queue, site bans, peers, invites and registration, site settings and kill switches, site pages, and image scanning.
- Errors as `application/problem+json` with reason codes, and field errors on `422`.
- A request budget per account and per address, a limit of 2 requests at once per account, a 5-second deadline for request bodies, and the `RateLimit-Policy`, `RateLimit` and `Retry-After` headers.
- Paged lists with `cursor`, and `limit` where the operation takes it.

The scopes for posting, commenting, voting, reporting, uploading, editing communities and your account exist, but no operation needs them yet.
