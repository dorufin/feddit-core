---
title: Built-in limits
description: The rate limits, caps and retention periods feddit-core applies on its own.
sidebar:
  order: 13
---

feddit-core applies these limits itself. None of them is a setting today. Most count by the client's address, so they work only when [the trusted-proxy setting](/self-hosting/reverse-proxy/) is right.

## Account and form limits

Counted in Postgres, so every web process shares them. Each limit is a fixed window: at most this many attempts in the window, counted from the first. A refused attempt counts too, so trying again during the window keeps it refused. An IPv6 client is counted by its `/64` block.

| What                                                                                                           | Per client address | Per account or address typed | Window     |
| -------------------------------------------------------------------------------------------------------------- | ------------------ | ---------------------------- | ---------- |
| Signing in with a password (only failures count)                                                               | 10                 | 5 per account                | 15 minutes |
| Typing the password again to change it, turn two-factor on or off, or delete the account (only failures count) | 10                 | 5 per account                | 15 minutes |
| Password reset mail, whether or not an account uses the address                                                | 10                 | 3 per address typed          | 1 hour     |
| Invite codes that match no invite                                                                              | 10                 |                              | 1 hour     |
| Another email verification link                                                                                |                    | 1 per account                | 1 minute   |
| Link previews (the server fetches an address a person typed)                                                   | 30                 | 20 per account               | 10 minutes |
| Comments (reply, edit or delete)                                                                               |                    | 30 per account               | 10 minutes |
| Looking up a remote handle or address                                                                          | 20                 | 10 per account               | 10 minutes |
| Reports                                                                                                        | 60                 | 30 per account               | 10 minutes |
| Creating a community, for members who are not site admins                                                      |                    | 10 per account               | 1 hour     |

Expired windows are deleted after a day by the worker.

## Inbox limits

Counted in memory, per web process, in one-minute windows:

- **Requests from other servers:** 300 a minute from one signing actor, and 1,200 a minute from all actors of one server, counted after the signature is checked.
- **Looking up an unknown signer's key** (which makes your server fetch it): 10 a minute per client address, 20 per server named in the key, 120 in all. Refreshing a known signer's key has its own budget: 10 per address, 30 per server, 200 in all.
- **Fetches while processing deliveries:** 120 a minute per remote server and 1,200 in all. A delivery that finds the budget spent waits and is tried again.
- **Stored delivery bodies:** 128 MiB an hour from one server and 512 MiB an hour in all.

Over the request, key lookup or stored-bytes limits, the inbox answers `429` with `Retry-After`, and the sending server retries later. These counts are per process: a restart resets them.

## Media proxy

Remote images reach visitors through web's media proxy:

- Each image fetch has 15 seconds, at most 3 redirects, and at most 10 MiB. A small avatar in a feed is cut at 256 KiB.
- Only JPEG, PNG, GIF, WebP and AVIF are passed on, judged by their first bytes.
- At most 32 fetches run at once in a web process, and 64 more wait their turn. Past that, the proxy answers `503` with `Retry-After: 2`. At the worst, the running fetches hold about 320 MiB of memory.

## Uploads

An uploaded image may be at most 8192 pixels on a side and 40 million pixels in all. See [Object storage](/self-hosting/object-storage/).

## Retention

The worker's clean-up job runs every hour and deletes, in batches, what federation no longer needs:

| Data                                  | Kept for                                               |
| ------------------------------------- | ------------------------------------------------------ |
| Raw inbox deliveries, once processed  | 14 days                                                |
| Outgoing deliveries, once settled     | 30 days                                                |
| Markers of activities already applied | 90 days                                                |
| Outbox events                         | 14 days, and only once every consumer has handled them |
| Ended rate-limit windows              | 1 day                                                  |

Anything still pending is never deleted.

## Database connections

Each web and worker process opens up to two pools of `DATABASE_POOL_MAX` connections (10 by default). Make sure Postgres's `max_connections` covers every process, plus the backup service and any `psql` sessions.
