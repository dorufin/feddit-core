---
title: Built-in limits
description: The rate limits, caps and retention periods feddit-core applies on its own.
sidebar:
  order: 14
---

feddit-core applies these limits itself. None of them is a setting today, except the cap on signed-out page renders in releases that include it. Most count by the client's address, so they work only when [the trusted-proxy setting](/self-hosting/reverse-proxy/) is right.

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
| Creating a community, for members who are not site admins (next release)                                       |                    | 10 per account               | 1 hour     |
| Creating an API token (every press of **Create token**, refused or not) (next release)                         |                    | 10 per account               | 1 hour     |
| Asking for a sign-in or sign-up email (next release)                                                           | 20                 |                              | 1 hour     |
| Asking for a sign-in or sign-up email, per address or handle typed from one client address (next release)      |                    | 5                            | 15 minutes |
| Typing an emailed sign-in code (next release)                                                                  | 30                 | 10 per email sent            | 15 minutes |
| Starting Google sign-in, or linking Google (next release)                                                      | 20                 | 10 per account               | 15 minutes |
| Asking for a code that confirms an action (next release)                                                       | 10                 |                              | 1 hour     |
| Asking for a code that confirms an action, per account (next release)                                          |                    | 5 per account                | 15 minutes |
| Typing a code that confirms an action (next release)                                                           | 30                 | 10 per account               | 15 minutes |

### Sign-in email

:::note
This arrives in the next release of feddit-core.
:::

Besides the rows above:

- The whole site sends at most 200 sign-in and sign-up emails an hour. Past that, asking is refused for everyone until the window ends.
- One address receives at most 5 sign-in or sign-up emails in 15 minutes. Further requests in that window send nothing, and the page looks the same.
- Five wrong codes end an emailed code, and five end a code that confirms an action.
- After 30 wrong sign-in codes for one address in a day, codes for that address are not accepted for the rest of the day. Its emails then carry only the link, which still works.
- An emailed sign-in code and link last 15 minutes, a code that confirms an action 10 minutes, and **Finish your account** 30 minutes after the address is confirmed. A trip to Google must come back within 10 minutes.

Expired windows are deleted after a day by the worker.

## Inbox limits

Counted in memory, per web process, in one-minute windows:

- **Requests from other servers:** 300 a minute from one signing actor, and 1,200 a minute from all actors of one server, counted after the signature is checked.
- **Looking up an unknown signer's key** (which makes your server fetch it): 10 a minute per client address, 20 per server named in the key, 120 in all. Refreshing a known signer's key has its own budget: 10 per address, 30 per server, 200 in all.
- **Fetches while processing deliveries:** 120 a minute per remote server and 1,200 in all. A delivery that finds the budget spent waits and is tried again.
- **Stored delivery bodies:** 128 MiB an hour from one server and 512 MiB an hour in all.
- **Delivery bodies waiting to be processed:** 8 MiB from one signing actor and 32 MiB from one server.
- **One delivery's body:** at most 512 KiB, or the inbox answers `413`.

Over the request, key lookup, waiting or stored-bytes limits, the inbox answers `429` with `Retry-After: 300`, and the sending server retries later. These counts are per process: a restart resets them.

## API limits

:::note
This arrives in the next release of feddit-core.
:::

The [API](/api/getting-started/) is off until an admin turns it on. Its limits apply per account, so every token of one account shares them.

- **Request budget:** 300 requests per 5 minutes per account, and 60 per 5 minutes per client address for requests without a valid token. Over budget, the API answers `429` with `Retry-After`.
- **Write budget:** every request with a valid token and a method other than `GET` or `HEAD` also spends 120 per 5 minutes per account. Over budget, writes answer `429` with `Retry-After`, while reads go on.
- **Creating posts:** 30 posts per hour per account through the API, refused `429` with `Retry-After` past that. Posts made on the website do not count.
- **Tokens not seen lately:** the web process remembers each token it has found valid until 10 minutes after its most recent valid request. A request with any other token is counted against the client's address before the token is checked, and once that address's budget is spent it is refused `429` without a check. At most 4 such checks run at once, and at most 2 for one address; past that, the API answers `503` with `Retry-After: 2`. The count is given back when the token proves valid. So repeated requests with bad tokens from one address are refused early, and can briefly hold up a valid token's first request from the same address.
- **Requests at once:** one account, or one address without a valid token, has at most 2 requests in flight, counted from when a request's body starts arriving until its answer is ready. At most 16 request bodies are read at once, and 4 API requests are handled at a time, with 16 more waiting up to 2 seconds for a turn. Past any of these, the API answers `503` with `Retry-After: 2`. Web pages do not count toward these limits.
- **Requests that fetch from other servers:** creating a link post, an edit that sends a link, and looking up an address run in a pool of their own, 2 at a time with 4 more waiting up to 2 seconds, and at most 1 per account, so a slow remote server holds up only them. A text post, or an edit that sends no link, is handled with the API's other requests. Past that, the API answers `503` with `Retry-After: 2`.
- **Request bodies:** at most 256 KiB, arriving in full within 5 seconds, or the API answers `413` or `408`.
- **The API switch** is read again at most every 5 seconds, so turning it on or off takes a few seconds to reach every request.

These counts, and the record of tokens seen valid, are held in the web process's memory. A restart resets them, and each web process counts on its own, so a second web process would allow up to twice as much. Run one web process, as [Requirements and architecture](/self-hosting/requirements/) describes.

The per-address limits are only as good as the client address feddit-core sees. With [the trusted-proxy setting](/self-hosting/reverse-proxy/) wrong, every client can look like one address (the proxy's own address when the setting is `none` behind a proxy, or one shared address when the value is invalid), so one client's requests use up the budget of everyone without a valid token, and bad tokens from anywhere hold up the first request of valid ones.

Tokens have limits of their own, kept in Postgres:

- An account may hold 20 live tokens.
- A token lasts at most 1 year, or 90 days with any moderation or admin scope.
- Creating tokens counts against the per-account limit in the table above.

See [Rate limits](/api/rate-limits/) for what clients see.

## Media proxy

Remote images reach visitors through web's media proxy:

- Each image fetch has 15 seconds, at most 3 redirects, and at most 10 MiB. A small avatar in a feed is cut at 256 KiB.
- Only JPEG, PNG, GIF, WebP and AVIF are passed on, judged by their first bytes.
- At most 32 fetches run at once in a web process, and 64 more wait their turn. Past that, the proxy answers `503` with `Retry-After: 2`. At the worst, the running fetches hold about 320 MiB of memory.

## Signed-out page renders

From the release that includes it, web caps the pages it renders at once for visitors without a session cookie, so federation and signed-in readers keep their turn. By default 6 render at once and 24 more wait up to 4 seconds; past that the visitor gets a short `503` page with `Retry-After: 5`. Federation requests, `/healthz`, `/readyz` and images never count. Web logs refusals at most once a minute, with counts by first path segment.

`FEDDIT_CORE_RENDER_CAP` changes it: `off` for no cap, a number for the renders at once (the queue is then four times it), or `<limit>,<queue>`. Any other value stops web at start. The count is per web process.

## Uploads

An uploaded image may be at most 8192 pixels on a side and 40 million pixels in all. See [Object storage](/self-hosting/object-storage/).

## Retention

The worker's clean-up job runs every hour and deletes, in batches, what federation no longer needs:

| Data                                  | Kept for                                               |
| ------------------------------------- | ------------------------------------------------------ |
| Raw inbox deliveries, once processed  | 14 days                                                |
| Outgoing deliveries, once settled     | 30 days; a boost's stay until it is taken back         |
| Markers of activities already applied | 90 days                                                |
| Outbox events                         | 14 days, and only once every consumer has handled them |
| Ended rate-limit windows              | 1 day                                                  |

Anything still pending is never deleted.

## Database connections

Each web and worker process opens up to two pools of `DATABASE_POOL_MAX` connections (10 by default). Make sure Postgres's `max_connections` covers every process, plus the backup service and any `psql` sessions.
