---
title: Edge cache
description: How feddit-core works with a caching layer in front of it and how purges are sent.
sidebar:
  order: 10
---

Remote images reach visitors through feddit-core's media proxy, at `/media/proxy/*`. By default every proxy answer is private: browsers keep an image for ten minutes, and no shared cache keeps it. If a CDN sits in front of your site, you can let it hold public images for up to an hour, so a popular image is fetched from its remote host about once an hour instead of once per visitor.

This is optional. Leave it off unless the proxy's traffic is a real cost for you.

The purge side of this integration speaks the Cloudflare cache purge API: it is the only CDN the edge cache supports today. Nothing else in feddit-core depends on a CDN.

## What web sends

| Answer                                                                                          | `Cache-Control`                      | Held by the edge            |
| ----------------------------------------------------------------------------------------------- | ------------------------------------ | --------------------------- |
| A `GET` for an image that was public when fetched, while the purge path is ready (below)        | `public, max-age=600, s-maxage=3600` | Up to 1 hour, purged by tag |
| Any other image (sensitive or removed content, a draft preview, a `HEAD`, purge path not ready) | `private, max-age=600`               | Never                       |
| A refusal or an error, and any image whose hash is on the blocked list                          | `no-store`                           | Never                       |

"Public when fetched" means a signed-out visitor may see the content the image belongs to, its community is live, the server it came from is allowed, its hash is not blocked, and the remote-media switch is on. A public answer also carries a `Cache-Tag` header (the CDN strips it before the browser sees it), a `Content-Length` and no cookies.

When a post, comment, account or community is taken down, the worker purges the tags of its images, normally within about 20 seconds, and sends the same purge again 150 seconds later.

## 1. Create the purge token

Create an API token at your CDN account with only the cache purge permission, limited to your site's zone. It needs nothing else.

Set both variables on **web and worker**:

```sh
CLOUDFLARE_ZONE_ID=<32 hexadecimal characters>
CLOUDFLARE_PURGE_TOKEN=<token>
```

With only one of them, or a malformed value, edge caching stays off and each process logs `edge cache: <names> missing or malformed; edge caching stays off` once. Values are never logged.

## 2. When answers are public

Web answers public only while the purge path is ready, all checked by the database's clock:

1. In the last 5 minutes, the worker made a request to the purge API that succeeded, for the same zone web is configured with. With nothing to purge, the worker proves the token every 2 minutes with a purge of an unused tag.
2. No purge has been owed for more than 2 minutes.
3. The worker's takedown consumer is keeping up: no takedown event older than 30 seconds is waiting for it.

So a stopped worker, a worker without the variables, or a zone id that differs between web and worker turns answers private within 5 minutes (30 seconds once a takedown is waiting), and a refused token at once. Images already held at the edge stay there for the rest of their hour unless a purge removes them.

## 3. Add the cache rule

Add one rule at the CDN, matching only your host and paths that start with `/media/proxy/`:

- Eligible for cache.
- Edge time to live: use the origin's `Cache-Control` if present, bypass the cache if not.
- Browser time to live: respect the origin.
- Leave the cache key at its default.

No other path gets a cache rule. Before you add it, check the zone's other settings:

- Serve stale content: off, in this rule and in any other rule that matches `/media/proxy/`.
- Serving saved copies while the origin is down: off.
- A persistent cache tier: off.
- No other rule may override the edge time to live for `/media/proxy/`.

Any of these can keep a taken-down image past its hour. Then check, with a public post's image:

```sh
curl -s -o /dev/null -D - "https://example.social/media/proxy/<signature>/<target>" \
  | grep -i -E '^(cache-control|cf-cache-status|age):'
```

Use `GET`, not `curl -I`: web answers a `HEAD` as private. The second request should be a cache hit. Then remove the post as a moderator, wait about 20 seconds, and check that the same address is no longer a hit.

## What the worker logs

A purge that works logs nothing. When one fails, the worker logs:

- `edge cache: ... refused the purge request ...; proxy images are answered private until it works`: the token's permission or zone is wrong. Logged at once and on every attempt.
- `edge cache: purge request failed <n> times in a row (<why>); the debt stays owed`: logged after 1, 2, 4, 8 and so on failures in a row. Retries back off from 20 seconds to 5 minutes.
- `edge cache: purge path works again after <n> failed requests`: it recovered.

To look at the state:

```sql
select * from edge_status;
select tag, send, due_at from edge_purges order by due_at;
```

`verified_at` in `edge_status` is the last successful purge request. Never delete or edit the `edge.purge` row of `outbox_cursors` by hand: takedowns it skips would never be purged.

## Limits

The worker sends at most one purge request every 15 seconds across all workers. More than 100 owed purges collapse into one purge of everything feddit-core has cached (the tag `pbm`).

## Turning it off

Do these in order:

1. Disable or delete the cache rule. Nothing new is cached from then on.
2. Purge the tag `pbm` at the CDN, so nothing it holds outlives the rule.
3. Remove `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_PURGE_TOKEN` from web and worker and restart them. Answers are private again.
4. Delete the token.

Removing the variables first would stop the purges while the CDN may still hold images for up to an hour.
