---
title: Reverse proxy and trusted proxy
description: How to put feddit-core behind a reverse proxy and which proxy headers it trusts.
sidebar:
  order: 8
---

Run feddit-core behind a reverse proxy that terminates TLS and forwards the whole domain to the web container's port 3000. The web process speaks plain HTTP.

## What the proxy must do

- **Forward the original `Host` header.** Other servers sign their deliveries, and the signature covers the host. A proxy that rewrites `Host` makes every delivery fail verification.
- **Pass the path, the query string and the request body unchanged.** The signature covers the path with its query, and the body's digest is checked byte for byte.
- **Let `POST /inbox` through.** Do not put a login, a challenge page or a firewall rule in front of the inbox or any actor's inbox. Other servers are not browsers and cannot pass them.
- **Compress the built script and style files** if your proxy can. From the next release, web compresses the answers it builds itself (pages, JSON and other text of 1 KiB or more) with Brotli or gzip, as the client accepts, but serves the files from the build as they are.
- **Do not cache pages.** No cache rule on `/u`, `/c`, `/post` or any other page. The only path that may be cached is `/media/proxy/*`, and only as described in [Edge cache](/self-hosting/edge-cache/).
- **Keep the host's clock in sync.** Signed requests carry a date, and feddit-core refuses one more than an hour away from its own clock.

## The trusted-proxy setting

feddit-core needs each client's address for its rate limits (sign-in, password and mail forms, lookups, reports and more; see [Built-in limits](/self-hosting/limits/)), for the inbox's limits on key lookups, for the API's per-address limits on requests without a valid token, and for the list of sessions in a person's settings. `FEDDIT_CORE_TRUSTED_PROXY` tells it where that address comes from:

| Value            | Where the client address comes from      | Use it when                                                                                                                             |
| ---------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `none` (default) | The address of the connection itself.    | Nothing sits between clients and web.                                                                                                   |
| `traefik`        | The **last** entry of `X-Forwarded-For`. | One reverse proxy sits in front, it appends the address it saw to `X-Forwarded-For`, and web accepts connections from that proxy alone. |
| `cloudflare`     | The `CF-Connecting-IP` header.           | A CDN that sets `CF-Connecting-IP` sits in front, and web accepts traffic that came through that CDN alone.                             |

When the named header is missing, feddit-core falls back to the connection's address. Any other value is a configuration error: every sign-in and every other rate-limited form fails, and the log says `FEDDIT_CORE_TRUSTED_PROXY: ...`, until you fix it. Meanwhile the API counts every request without a valid token as coming from one shared address, and the inbox uses the connection's address, as with `none`.

Despite its name, `traefik` works with any reverse proxy: it means only "the last `X-Forwarded-For` entry". Any proxy that appends the connecting address to that header as its last entry fits.

### Operator duties

- Only use `traefik` or `cloudflare` when web cannot be reached except through that proxy or CDN. Bind web's port to the proxy's network, or firewall it, so nothing else connects to it. A header is only as trustworthy as the one hop that sets it.
- Only use `cloudflare` when your server accepts traffic from that CDN's addresses alone.
- With two hops in front (a CDN, then your proxy), the last `X-Forwarded-For` entry is the CDN's address, not the visitor's. Use `cloudflare` once the server takes traffic from the CDN alone.

### What breaks when it is wrong

- **Left at `none` behind a proxy:** every client appears to come from the proxy's address. All visitors share one budget per address, so a handful of failed sign-ins or reset requests from anyone refuses everyone for the rest of the window. The inbox's per-address allowance for looking up unknown signers is shared by every server that delivers to you, so new peers are refused more often. API requests without a valid token all draw on one address budget. The session list shows the proxy's address for everyone.
- **A header value with web reachable directly:** the address feddit-core records no longer reliably belongs to the client, so the per-address limits stop doing their job. Fix the network so web is reachable only through the proxy, or go back to `none`.

## Check it

After you set it, sign in from two networks and open the session list at `/settings/security`. Each session shows a shortened form of the address it signed in from (the last part replaced by `x`). It should be your own network's address, not the proxy's.
