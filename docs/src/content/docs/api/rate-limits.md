---
title: Rate limits
description: How requests are limited and which headers report the limits.
sidebar:
  order: 3
---

The API limits how often a client may call it, how many of its requests run at once and how long a request body may take to arrive. Limits are per account, not per token: every token of one account shares them. Every answer says where its budget stands.

## Request budgets

| Who                                         | Budget       | Window    |
| ------------------------------------------- | ------------ | --------- |
| An account, for requests with a valid token | 300 requests | 5 minutes |
| A client address, for every other request   | 60 requests  | 5 minutes |

- A request with a valid token counts against its owner's account, whichever of the account's tokens it carries. It is never refused because of other callers at the same address.
- A request without a token (`GET /api/v1/site`, `GET /api/v1/openapi.json`), and every request whose token is refused, counts against the client's address. An IPv6 client is counted by its `/64` block.
- A request counts as soon as its token is checked, whatever its answer: a `404`, a `422`, a refused `429` or a `503` counts too, so retrying during the window keeps it refused.
- A CORS preflight (`OPTIONS`) counts against nothing. Nothing is counted while the API is turned off.
- Each window is fixed: it starts with the first request and lasts 5 minutes, then the count starts again.

When a budget is spent, the API answers `429` with the code `rate.limited` and a `Retry-After` header. This holds for a request whose token is refused, too: once the address budget is spent, it gets `429` rather than `401`.

The client's address is the one the site's [trusted-proxy setting](/self-hosting/reverse-proxy/) gives it.

## Requests at once

The API runs a few requests at a time and lets a few more wait up to 2 seconds for a turn. One account, all its tokens together, has at most 2 requests running or waiting at once; a client without a valid token has the same share per address. Past either limit, the API answers `503` with the code `api.busy` and `Retry-After: 2`.

A request waits for its turn only once its body has arrived in full, so a slow upload never holds one. This limit is the API's own and counts no web pages.

## Request bodies

A request body must arrive in full within 5 seconds. A slower one is refused with `408` and the code `api.body_timeout`. A body may be at most 256 KiB. See [Conventions](/api/conventions/#request-bodies).

## Action budgets

Some website forms also count per account: comments, reports, link previews and remote lookups. See [Built-in limits](/self-hosting/limits/). The operations in this version of the API spend none of these budgets: they read, moderate and administer.

## Headers

Every answer carries two headers, in the syntax of the IETF draft for rate-limit headers:

```http
RateLimit-Policy: "account";q=300;w=300
RateLimit: "account";r=287;t=164
```

- The policy name is `account` for a request counted against its account, and `address` for one counted against the client's address (`"address";q=60;w=300`).
- `q` is the budget and `w` the window, in seconds.
- `r` is the number of requests left in this window. `t` is the number of seconds until the window ends.
- `r=0` means the next request in this window is refused.

A `429` also carries `Retry-After`, in seconds, equal to `t`. A `503` from `api.busy` carries `Retry-After: 2`.

A preflight, and every answer while the API is off, reports the address budget without counting the request.

Browsers can read these headers: the API exposes `RateLimit`, `RateLimit-Policy`, `Retry-After` and `WWW-Authenticate` to cross-origin scripts.

## Backing off

A well-behaved client:

1. Reads `RateLimit` on every answer. When `r` reaches `0`, it waits `t` seconds before the next request.
2. On a `429` or a `503`, waits the number of seconds in `Retry-After`, then tries again. If the same request is refused again, it waits longer each time.
3. Does not retry other `4xx` answers unchanged: they will fail the same way. See [Errors](/api/errors/).
4. Sends one or two requests at a time per account, never many in parallel: a third at once is refused.
5. Fetches `GET /api/v1/site` and the OpenAPI document once and keeps them, rather than asking on every run.

A shell example that waits as told:

```sh
curl -sS -D headers.txt -o body.json \
  -H "Authorization: Bearer $FEDDIT_CORE_TOKEN" \
  https://example.social/api/v1/token
wait=$(grep -i '^retry-after:' headers.txt | tr -dc '0-9')
[ -n "$wait" ] && sleep "$wait"
```
