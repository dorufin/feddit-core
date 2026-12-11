---
title: Delivery
description: How feddit-core sends activities, chooses inboxes and Announce shapes, retries, and what a receiving server can expect.
sidebar:
  order: 5
---

Outbound activities are built when something happens on feddit-core, stored, and queued as one delivery per activity and inbox. A worker sends the queue every two seconds.

## Which inboxes

- **Shared inboxes first.** A follower's `endpoints.sharedInbox` is used when it has one, else its own inbox, and each inbox appears once. A server with a hundred followers of a community gets one delivery per activity.
- **The origin is skipped.** When a community relays an activity that came from another server, that server is not sent its own activity back.
- **One shape per inbox.** A community announces each activity to a follower inbox in exactly one shape, chosen by the follower server's NodeInfo `software.name` (see below).
- **Blocked servers are left out.** A server the admin has blocked is not sent anything; see [Inbox and refusals](/federation/inbox-and-refusals/) for the inbound side.

## Announce shapes

| Follower software                                                                                                               | Shape                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Lemmy, PieFed, Mbin, kbin, Sublinks, lotide, feddit-core, and any software not listed below                                         | `Announce(Create(Page))` and the other activities, announced (FEP-1b12) |
| mastodon, hometown, glitch, pleroma, akkoma, misskey, calckey, firefish, iceshrimp, sharkey, foundkey, gotosocial, snac, takahe | `Announce(Page)` for a new post only                                    |

A server whose NodeInfo cannot be read gets the FEP-1b12 shape until it can be. If two followers on one shared inbox would get different shapes, the inbox gets FEP-1b12. feddit-core reads a server's NodeInfo when it first resolves one of its actors (before accepting its `Follow`), again before the first delivery to it, and once a day after that. A failed read is retried after ten minutes.

## Mastodon-like followers

feddit-core is built on the expectation that Mastodon applies an `Announce` only of a post it can resolve, and reads an actor's `Update` only from the actor itself. So a feddit-core community sends followers on the Mastodon-like software listed above only the following. No Mastodon-like server is run in feddit-core's tests; this path is checked against a scripted peer.

| Event in a feddit-core community                                                                     | Threadiverse and unknown servers   | Mastodon-like servers                                                 |
| ------------------------------------------------------------------------------------------------ | ---------------------------------- | --------------------------------------------------------------------- |
| New post                                                                                         | `Announce(Create(Page))`           | `Announce(Page)`                                                      |
| Post edited                                                                                      | `Announce(Update(Page))`           | `Update(Page)` from the author, not announced                         |
| Post deleted by its author                                                                       | `Announce(Delete)`                 | `Undo(Announce)` from the community, then the author's `Delete`       |
| Post removed by a moderator, local author                                                        | `Announce(Delete)` with the reason | the same as an author's deletion; the `Delete` has no `summary`       |
| Post removed by a moderator, remote author                                                       | `Announce(Delete)` with the reason | `Undo(Announce)` only                                                 |
| A remote server's `Delete` of a post, relayed (its author's deletion or its moderator's removal) | the received activity, announced   | `Undo(Announce)`, plus the author's `Delete` when the author is local |
| Ban with content removal                                                                         | `Announce(Block)`                  | the member's removed posts withdrawn, as for a removal                |
| Community edited                                                                                 | `Announce(Update(Group))`          | `Update(Group)` from the community                                    |
| Restore, lock, unlock, pin, other bans, comments, votes                                          | announced as usual                 | nothing                                                               |

A restored post is not sent again to Mastodon-like servers, on the expectation that they keep a Tombstone of a deleted status and would refuse a new `Create` of it. The posts a ban with content removal takes down are withdrawn in batches of 200.

## Relaying remote activity

When a remote server sends a post, comment, vote, edit, deletion or moderator action to a community hosted on feddit-core, feddit-core applies it and the community announces it to its followers, except the sending server. The `Announce` embeds the received activity byte for byte, because re-serialising parsed JSON can change what Lemmy's parser needs. A Note that feddit-core turned into a post (a top-level Note addressed to the community) is relayed as the `Page` it was stored as.

## Sending

Each delivery is one `POST`:

- signed once, with the sending actor's key (see [Objects and signing](/federation/objects-and-signing/#http-signatures));
- `User-Agent: feddit-core/<version> (+https://<host>)`;
- redirects are not followed;
- the request times out after 15 seconds and at most 64 KiB of the answer is read;
- the destination must be a public `https` address. Private, loopback and other non-public addresses are refused, and an actor whose inbox points at one is never stored.

## Outcomes and retries

| Answer                                                                                            | Result                             |
| ------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `2xx`                                                                                             | Delivered                          |
| `408`, `429`, `5xx`, a timeout, a connection error                                                | Retried                            |
| Any other `4xx` (`401`, `403`, `404`, `410` and `425` included), any `3xx`, a refused destination | Failed, never retried              |
| The server is dormant (below)                                                                     | Skipped, except one delivery a day |
| The server is blocked, read just before sending                                                   | Skipped, never retried             |
| The content was deleted or removed after the activity was queued                                  | Skipped, never retried             |

Retries wait 10 s, 30 s, 90 s, 270 s, 810 s, 2,430 s, 7,290 s, then 6 hours twice: ten attempts over 54,130 seconds, about 15 hours from the first failure. A `Retry-After` header (seconds or an HTTP date) can lengthen a wait, up to 6 hours. A server that is down for longer misses the activity.

The last row applies to a `Create`, `Update` or `Announce` whose content is no longer servable, or shows an upload of the sending server that has since been taken down. `Delete`, `Undo`, votes, follows and actor updates are always sent as queued.

**Dormant servers.** A server whose deliveries have kept failing for a week, and that has sent nothing in that week, is dormant: its deliveries are skipped except one a day, which probes it. A delivered probe, or any activity from that server, makes it active again.

**Pausing.** An admin can switch outbound federation off. Queued deliveries then wait, with no attempts counted, and go out when it is switched on again.

## What a receiving server can expect

- **At least once.** A worker that dies mid-delivery leaves a lease that runs out after 60 seconds, and the delivery is sent again. Deduplicate on the activity `id`.
- **Stable ids.** Every activity feddit-core sends is served at its id (except a `Flag`), so it can be fetched to verify it. An `Announce` of content that has since gone answers `410` there.
- **The same body on retries.** The body of a delivery is fixed when it is queued; a retry signs it again with a fresh `Date`.
- **Follows.** An unanswered `Follow` is sent again with a fresh id after 5 and 15 minutes, then left pending. An `Accept` must embed the `Follow` it answers.
- **Mentions.** A person mentioned in a post or comment, whom no `Announce` reaches, gets the author's activity directly, and later edits, deletions and removals of it too, even after the mention is edited out.
- **Errors.** Answer `4xx` only when the activity itself is refused: it is never retried. Answer `429` or `5xx` with `Retry-After` when you want it again later.
