---
title: Rate limits
description: How requests are limited and which headers report the limits.
sidebar:
  order: 3
---

:::note
This arrives in the next release of feddit-core.
:::

The API limits how often a client may call it, how often an account may write, how many of its requests are in flight at once and how long a request body may take to arrive. Limits are per account, not per token: every token of one account shares them. Every answer says where its budget stands.

## Request budgets

| Who                                         | Budget       | Window    |
| ------------------------------------------- | ------------ | --------- |
| An account, for requests with a valid token | 300 requests | 5 minutes |
| A client address, for every other request   | 60 requests  | 5 minutes |

An account's writes have a [budget of their own](#write-budget) as well.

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

## Write budget

Every request with a valid token and a method other than `GET` or `HEAD` (`POST`, `PUT`, `PATCH` or `DELETE`) also counts against its account's write budget: 120 requests per 5 minutes, all the account's tokens together. A write counts against both budgets, so it spends one of the 300 requests and one of the 120 writes.

- `POST /api/v1/resolve` is a write here, although it needs only the `read` scope.
- A write is counted once the request budget lets it through, before the operation is looked up, so a write that ends `404`, `405`, `403` or `422` counts too. A request the request budget refuses does not count against the write budget.
- Requests without a valid token have no write budget: they count only against their address.

When the write budget is spent, writes are refused with `429`, `rate.limited` and `Retry-After`, while reads go on until the request budget is spent.

## Requests at once

One account, all its tokens together, has at most 2 requests in flight at once; a client without a valid token has the same share per address. A request takes its place once its token and scope are checked, before its body is read, and holds it until its answer is ready, so a body still uploading holds one of the two. A third request at once answers `503` with the code `api.busy` and `Retry-After: 2`.

The API also has limits across the whole site:

- At most 16 request bodies are read at once.
- At most 4 requests are handled at once, and 16 more wait up to 2 seconds for a turn. A request joins the line only once its body has arrived in full.

Past any of these, the API answers `503` with `api.busy` and `Retry-After: 2`. These limits are the API's own and count no web pages.

### Operations that fetch from other servers

Requests that may fetch from other servers, for a link preview or a lookup, are handled in a small pool of their own instead of the 4 places above, so a slow remote server holds up only them. Which pool a request uses is decided from what it sends:

- Creating a link post (`POST /api/v1/posts` with a `url`) uses this pool. Creating a text post uses the 4 places above.
- Editing a post (`PATCH /api/v1/posts/{id}`) with a `url` uses this pool, even when the address is unchanged. An edit that sends no `url` uses the 4 places above.
- Looking up an address (`POST /api/v1/resolve`) always uses this pool.
- A post create or edit whose input fails the operation's checks fetches nothing, so it uses the 4 places above. A lookup uses this pool even when its input fails.

In this pool:

- At most 2 requests are handled at once across the site, and 4 more wait up to 2 seconds for a turn.
- One account has at most 1 of them handled or waiting at once. It still counts as one of the account's 2 requests in flight.

Past either, the answer is `503` with `api.busy` and `Retry-After: 2`, while the account's other requests go on.

## Request bodies

A request body must arrive in full within 5 seconds of when it starts to be read. A slower one is refused with `408` and the code `api.body_timeout`. A body may be at most 256 KiB. See [Conventions](/api/conventions/#request-bodies).

## Creating posts

Creating a post through the API, text or link, also spends an allowance of its own: 30 posts per hour per account, all its tokens together. The website's own post form has no such allowance, so posts made there do not count.

- A post is counted once its fields pass the checks made on arrival, so a post refused afterwards counts too: one for a community it may not post in, for example, or a link post refused with `422` because neither it nor the linked page has a title. A post refused by the checks on arrival does not count.
- A refused try counts as well, so retrying during the hour keeps it refused.
- The hour starts with the first post counted and is fixed, like the request budgets' windows.
- The count is kept in the memory of the web process, so it starts again when the site restarts.

When it is spent, the answer is `429` with `rate.limited` and `Retry-After` set to the seconds left in the hour. The allowance is not reported in the `RateLimit` headers, which still report the request or write budget.

## Budgets shared with the website

Some writes also spend one of the website's own per-account budgets, the same one the website's form spends, so the API and the website draw on one budget. They are counted per account only, never per address.

| Write                                                            | Also spends                      |
| ---------------------------------------------------------------- | -------------------------------- |
| Creating a link post, or giving a link post a new address        | Link previews: 20 per 10 minutes |
| Commenting, replying, editing or deleting a comment              | Comments: 30 per 10 minutes      |
| Filing a report                                                  | Reports: 30 per 10 minutes       |
| `POST /resolve`, only when the lookup goes out to another server | Lookups: 10 per 10 minutes       |

Nothing else spends one: text posts (which spend only [their own allowance](#creating-posts)), editing a post without changing its address, deleting and restoring posts, votes, follows, saves, blocks, pins, notifications, the profile, community edits, and the moderation and admin operations. They all still count against the write budget. See [Posting and your account](/api/posting-and-your-account/).

A spent budget is refused with `429`, `rate.limited` and `Retry-After` set to the budget's whole window, 600 seconds, since the website's budgets keep no time of their own for when a window ends. That answer's `RateLimit` header still reports the request or write budget. The website's own limits on these are in [Built-in limits](/self-hosting/limits/).

## Headers

Every answer carries two headers, in the syntax of the IETF draft for rate-limit headers. An answer to a request with a valid token lists both of the account's budgets, whatever its method:

```http
RateLimit-Policy: "account";q=300;w=300, "write";q=120;w=300
RateLimit: "account";r=287;t=164
```

An answer counted against the client's address lists only the address budget:

```http
RateLimit-Policy: "address";q=60;w=300
RateLimit: "address";r=58;t=241
```

- `RateLimit-Policy` names each budget, with `q` the number of requests it allows and `w` its window, in seconds.
- `RateLimit` reports one budget: the one nearer its limit. That is `account` or `address`, or `write` for a write when the write budget has fewer requests left than the request budget, or is spent.
- `r` is the number of requests left in that budget's window. `t` is the number of seconds until the window ends, at least `1`.
- `r=0` means the next request it counts in this window is refused.

A `429` for a spent request or write budget also carries `Retry-After`, in seconds, equal to `t`. A `429` for a [budget shared with the website](#budgets-shared-with-the-website) carries that budget's own `Retry-After`, and one for the [post allowance](#creating-posts) the seconds left in its hour. A `503` from `api.busy` carries `Retry-After: 2`.

A preflight, and every answer while the API is off, reports the address budget without counting the request.

Browsers can read these headers: the API exposes `RateLimit`, `RateLimit-Policy`, `Retry-After` and `WWW-Authenticate` to cross-origin scripts.

## Backing off

A well-behaved client:

1. Reads `RateLimit` on every answer. When `r` reaches `0`, it waits `t` seconds before the next request that budget counts. A script that writes a lot spaces its writes over the window.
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
