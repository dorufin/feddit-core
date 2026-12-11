---
title: Rate limits
description: How requests are limited and which headers report the limits.
sidebar:
  order: 3
---

The API limits how often a client may call it, how many of its requests are in flight at once and how long a request body may take to arrive. Limits are per account, not per token: every token of one account shares them. Every answer says where its budget stands.

## Request budgets

| Who                                         | Budget       | Window    |
| ------------------------------------------- | ------------ | --------- |
| An account, for requests with a valid token | 300 requests | 5 minutes |
| A client address, for every other request   | 60 requests  | 5 minutes |

- A request with a valid token counts against its owner's account, whichever of the account's tokens it carries.
- A request without a token (`GET /api/v1/site`, `GET /api/v1/openapi.json`), and every request whose token is refused, counts against the client's address. An IPv6 client is counted by its `/64` block.
- A request counts whatever its answer: a `404`, a `422`, a refused `429` or a `503` counts too, so retrying during the window keeps it refused.
- A CORS preflight (`OPTIONS`) counts against nothing. Nothing is counted while the API is turned off.
- Each window is fixed: it starts with the first request and lasts 5 minutes, then the count starts again.

When a budget is spent, the API answers `429` with the code `rate.limited` and a `Retry-After` header. This holds for a request whose token is refused, too: once the address budget is spent, it gets `429` rather than `401`.

The client's address is the one the site's [trusted-proxy setting](/self-hosting/reverse-proxy/) gives it.

### Tokens the server has not seen lately

The server remembers each token it has found valid until 10 minutes after the token's most recent valid request. A request whose token it has not found valid in that time is counted against the client's address before the token is checked:

- If the address budget is already spent, the answer is `429` and the token is not checked.
- At most 4 such checks run at once across the site, and at most 2 for one address. Past either, the answer is `503` with `api.busy` and `Retry-After: 2`, and the request stays counted against the address.
- If the token proves valid, the count is given back to the address and the request counts against the account instead. From then on, while the server remembers the token, its requests count only against the account, and requests from other callers at the same address do not affect them.
- If the token is refused, the request stays counted against the address.

So repeated requests with bad tokens from one address are refused early, without a check. They can also hold up the first request of a valid token from the same address: it gets `429` until the address's window ends (its `Retry-After` says when, at most 5 minutes), or `503` for 2 seconds while that address's checks are busy. These answers report the `address` budget in their headers, even for a valid token.

Every token is still checked on every request, so a revoked or expired token, or a change to its account, takes effect at once.

## Requests at once

One account, all its tokens together, has at most 2 requests in flight at once; a client without a valid token has the same share per address. A request holds its place from when its body starts arriving (for a request without a body, once its token and scope are checked) until its answer is ready, so a body still uploading holds one of the two. A third request at once answers `503` with the code `api.busy` and `Retry-After: 2`.

The API also has limits across the whole site:

- At most 16 request bodies are read at once.
- At most 4 requests are handled at once, and 16 more wait up to 2 seconds for a turn. A request joins the line only once its body has arrived in full.

Past any of these, the API answers `503` with `api.busy` and `Retry-After: 2`. These limits are the API's own and count no web pages.

## Request bodies

A request body must arrive in full within 5 seconds of when it starts to be read. A slower one is refused with `408` and the code `api.body_timeout`. A body may be at most 256 KiB. See [Conventions](/api/conventions/#request-bodies).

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
- `r` is the number of requests left in this window. `t` is the number of seconds until the window ends, at least `1`.
- `r=0` means the next request in this window is refused.

A `429` also carries `Retry-After`, in seconds, equal to `t`. A `503` from `api.busy` carries `Retry-After: 2`.

A preflight, and every answer while the API is off, reports the address budget without counting the request.

Browsers can read these headers: the API exposes `RateLimit`, `RateLimit-Policy`, `Retry-After` and `WWW-Authenticate` to cross-origin scripts.

## Backing off

A well-behaved client:

1. Reads `RateLimit` on every answer. When `r` reaches `0`, it waits `t` seconds before the next request.
2. On a `429` or a `503`, waits the number of seconds in `Retry-After`, then tries again. If the same request is refused again, it waits longer each time.
3. Does not retry other `4xx` answers unchanged: they will fail the same way. On a `401`, it stops and asks for a new token. See [Errors](/api/errors/).
4. Sends one or two requests at a time per account, never many in parallel: a third at once is refused. A request still uploading its body counts as one of the two.
5. Fetches `GET /api/v1/site` and the OpenAPI document once and keeps them, rather than asking on every run.

A shell example that waits as told:

```sh
curl -sS -D headers.txt -o body.json \
  -H "Authorization: Bearer $FEDDIT_CORE_TOKEN" \
  https://example.social/api/v1/token
wait=$(grep -i '^retry-after:' headers.txt | tr -dc '0-9')
[ -n "$wait" ] && sleep "$wait"
```
