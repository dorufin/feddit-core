---
title: Getting started
description: How to make a first request to the feddit-core API.
sidebar:
  order: 1
---

:::note
This arrives in the next release of feddit-core.
:::

feddit-core has a JSON API under `/api/v1` for scripts, bots and tools. Every request acts as the account that made the token it carries, and can do no more than that account can do on the website.

## Turn the API on

The API is off by default, so a new instance exposes nothing until an admin chooses to. A site admin turns it on in **Admin**, **Settings**, under **Kill switches**: the **API** switch, button **Turn the API on**. See [Kill switches](/administering/kill-switches/).

While the API is off, every API request answers `404` with the code `api.disabled`, including the operations that need no token. Turning it off again with **Turn the API off** stops every API request within a few seconds. Tokens are kept, and work again when the API is turned back on.

## Check that the API answers

`GET /api/v1/site` needs no token:

```sh
curl https://example.social/api/v1/site
```

```json
{
  "name": "Example Social",
  "description": "A place for gardeners.",
  "host": "example.social",
  "software": { "name": "feddit-core", "version": "0.1.0" },
  "registration": { "enabled": true, "inviteRequired": true }
}
```

`registration.enabled` says whether sign-up is on. `registration.inviteRequired` is `true`: sign-up needs an invite.

## Create a token

Sign in on the website, open the account menu, choose **Settings**, then the **API tokens** tab, and press **New token**. Give it a **Name**, choose what it can do, for example **Read only**, and press **Create token**. Press **Copy** straight away: the token is shown once. [Tokens and scopes](/api/tokens-and-scopes/) has the details.

Keep the token out of your code, for example in an environment variable that your script reads:

```sh
export FEDDIT_CORE_TOKEN='pblp_q3HvR8tLm2XwZ5bN7cK1yP4dF9gJ6sA0eU2iO8rT5wY_k4Rz7Q'
```

That token is an invented example and does not work.

## Make the first request

Send the token in the `Authorization` header with the `Bearer` scheme. `GET /api/v1/token` describes the token you send and the account it acts for. It works with a token of any scope:

```sh
curl https://example.social/api/v1/token \
  -H "Authorization: Bearer $FEDDIT_CORE_TOKEN"
```

```json
{
  "name": "Feed reader",
  "scopes": ["read"],
  "expiresAt": "2027-03-11T09:30:00.000Z",
  "owner": {
    "id": "01938f6e-5a2c-7b4d-9e1f-3c8a6d2b7e40",
    "handle": "rowan@example.social",
    "siteRole": "user"
  }
}
```

Without a token this answers `401` with the code `auth.required`. With a token that is wrong, revoked or expired it answers `401` with `auth.token_invalid` or `auth.token_expired`. See [Errors](/api/errors/).

Every answer carries the `RateLimit-Policy` and `RateLimit` headers. Add `-i` to curl to see them. See [Rate limits](/api/rate-limits/).

## Read the OpenAPI document

`GET /api/v1/openapi.json` needs no token. It describes every operation the instance has, as OpenAPI 3.1:

```sh
curl https://example.social/api/v1/openapi.json
```

- `servers` holds the instance's API base, such as `https://example.social/api/v1`.
- `info.version` is the instance's feddit-core version, not the API's version.
- Each operation names the one scope it needs, twice: in its `security` requirement and in `x-feddit-core-scope`. `none` means it takes no token, `any` means any valid token.
- Request and response bodies are JSON Schema (draft 2020-12), so most OpenAPI client generators can read the document.

The same operations are listed in the [API reference](/api/reference/).

## Next

- [Tokens and scopes](/api/tokens-and-scopes/): what a token may do, what ends one, and how to revoke one.
- [Posting and your account](/api/posting-and-your-account/): how a token posts, comments, votes, reports and looks after its own account.
- [Moderation and admin](/api/moderation-and-admin/): how the moderation and admin operations are organised.
- [Conventions](/api/conventions/): ids, handles, timestamps, bodies, CORS and caching.
- [Rate limits](/api/rate-limits/) and [Errors](/api/errors/): how to behave when the API says no.
