---
title: Changelog
description: Changes to the API, newest first.
sidebar:
  order: 7
---

Changes to the API, newest first.

## Not yet released

The first version of the API, under `/api/v1`.

- Off by default: a site admin turns it on with the **API** switch under **Kill switches**.
- Token authentication with the `Bearer` scheme. Members create and revoke tokens on the website, under **Settings**, **API tokens**. Tokens expire, and carry scopes that narrow what they may do.
- Admin scopes for site admins, only on tokens created in a session that passed two-factor, lasting at most 90 days.
- `GET /api/v1/site`: the instance's name, description, software and sign-up state, without a token.
- `GET /api/v1/token`: the calling token and the account it acts for.
- `GET /api/v1/openapi.json`: the OpenAPI 3.1 document of every operation, without a token.
- Errors as `application/problem+json` with reason codes, and field errors on `422`.
- Request budgets per token and per address, action budgets shared with the website, a limit on requests at once, and the `RateLimit-Policy`, `RateLimit` and `Retry-After` headers.
- Lists with `cursor` and `limit`.
