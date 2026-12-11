---
title: Rate limits
description: How requests are limited and which headers report the limits.
sidebar:
  order: 3
---

The API limits how often a client may call it, how often an account may take some actions, and how many requests run at once. Every answer says where its budget stands.

## Request budgets

| Who                                        | Budget       | Window    |
| ------------------------------------------ | ------------ | --------- |
| A valid token                              | 300 requests | 5 minutes |
| A client address, for requests without one | 60 requests  | 5 minutes |

- A request with a valid token counts only against that token. It is never refused because of other callers at the same address.
- A request without a token (`GET /api/v1/site`, `GET /api/v1/openapi.json`), and every request whose token is refused, counts against the client's address. An IPv6 client is counted by its `/64` block.
- Every request counts, whatever its answer: a `404`, a `422` or a refused `429` counts too, so retrying during the window keeps it refused.
- A CORS preflight (`OPTIONS`) and a request turned away with `api.busy` count against nothing. Nothing is counted while the API is turned off.
- Each window is fixed: it starts with the first request and lasts 5 minutes, then the count starts again.

When a budget is spent, the API answers `429` with the code `rate.limited` and a `Retry-After` header.

The counts are kept in the web process's memory. They start again when it restarts, and a site that runs more than one web process counts in each separately. The client's address is the one the site's [trusted-proxy setting](/self-hosting/reverse-proxy/) gives it.

## Action budgets

Some writes also spend a per-account budget that the website's forms spend. The API and the website draw on the same budget, so the API is not a way around it:

| Action                                                 | Per account | Window     |
| ------------------------------------------------------ | ----------- | ---------- |
| Comments (reply, edit or delete)                       | 30          | 10 minutes |
| Reports                                                | 30          | 10 minutes |
| Link previews (the server fetches an address you give) | 20          | 10 minutes |
| Looking up a remote handle or address                  | 10          | 10 minutes |

A spent action budget answers `429` with the code `rate.limited`, and its `Retry-After` is the window's full length, in seconds.

See [Built-in limits](/self-hosting/limits/) for the website's own limits.

## Requests at once

Each web process runs at most 4 API requests at a time, and lets 16 more wait up to 2 seconds for a turn. Past that, the API answers `503` with the code `api.busy` and `Retry-After: 2`. This limit is the API's own and counts no web pages.

## Headers

Every answer carries two headers, in the syntax of the IETF draft for rate-limit headers:

```http
RateLimit-Policy: "token";q=300;w=300
RateLimit: "token";r=287;t=164
```

- The policy name is `token` for a request counted against its token, and `address` for one counted against the client's address.
- `q` is the budget and `w` the window, in seconds.
- `r` is the number of requests left in this window. `t` is the number of seconds until the window ends.
- `r=0` means the next request in this window is refused.

A `429` also carries `Retry-After`, in seconds. For a spent request budget it equals `t`. For a spent action budget it can be longer, and `RateLimit` still reports the request budget, so wait for `Retry-After`.

A `503` from `api.busy`, a preflight, and every answer while the API is off report the address budget without counting the request.

Browsers can read these headers: the API exposes `RateLimit`, `RateLimit-Policy`, `Retry-After` and `WWW-Authenticate` to cross-origin scripts.

## Backing off

A well-behaved client:

1. Reads `RateLimit` on every answer. When `r` reaches `0`, it waits `t` seconds before the next request.
2. On a `429` or a `503`, waits the number of seconds in `Retry-After`, then tries again. If the same request is refused again, it waits longer each time.
3. Does not retry other `4xx` answers unchanged: they will fail the same way. See [Errors](/api/errors/).
4. Sends one or two requests at a time rather than many in parallel.
5. Fetches `GET /api/v1/site` and the OpenAPI document once and keeps them, rather than asking on every run.

A shell example that waits as told:

```sh
curl -sS -D headers.txt -o body.json \
  -H "Authorization: Bearer $FEDDIT_CORE_TOKEN" \
  https://example.social/api/v1/token
wait=$(grep -i '^retry-after:' headers.txt | tr -dc '0-9')
[ -n "$wait" ] && sleep "$wait"
```
