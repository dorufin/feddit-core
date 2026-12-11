---
title: Compatibility
description: Which threadiverse servers feddit-core federates with, the versions tested and the latest results.
sidebar:
  order: 1
---

feddit-core's federation is tested end to end against real servers running in a closed network: the production image of feddit-core on one side, released versions of the other servers, configured for a closed network, on the other. The test suite and how to run it are described in [Federation lab](/contributing/federation-lab/).

## Tested versions

| Server | Version |
| ------ | ------- |
| Lemmy  | 0.19.21 |
| PieFed | 1.8.11  |
| Mbin   | 1.11.0  |

Latest full run: **2026-11-10**. No scenario failed. A few results are marked _known_: the peer behaves in a documented way that stops the scenario from completing (see the notes below and [Known quirks](/federation/known-quirks/)). _n/a_ means the scenario cannot be driven on that server.

## Results

| Scenario                                                                                   | Lemmy | PieFed | Mbin  |
| ------------------------------------------------------------------------------------------ | ----- | ------ | ----- |
| A peer's user follows a feddit-core community, and the Accept arrives                          | pass  | pass   | pass  |
| A feddit-core user follows a peer's community: Accept, backfill, moderators mirrored, unfollow | pass  | pass   | pass  |
| Text and link posts from feddit-core: create, edit, delete                                     | pass  | pass   | pass  |
| A peer's post is stored once and relayed to the other servers                              | pass  | pass   | pass  |
| A peer's post shown on the other servers through feddit-core's relay                           | pass  | pass   | pass  |
| Comments into feddit-core: threaded, edited, deleted                                           | pass  | pass   | pass  |
| Comments out of feddit-core: threaded, edited, deleted                                         | pass  | pass   | pass  |
| Votes both ways, with undo                                                                 | pass  | pass   | pass  |
| A remote NSFW post is refused                                                              | pass  | pass   | pass  |
| feddit-core moderation shown on the peer                                                       | pass  | pass   | known |
| The peer's moderation applied on feddit-core                                                   | pass  | known  | known |
| A remote moderator added and removed                                                       | pass  | pass   | n/a   |
| A downvote for an older post that feddit-core fetches first                                    | pass  | pass   | n/a   |
| feddit-core site-bans a peer's user                                                            | pass  | pass   | pass  |
| The peer site-bans its own user                                                            | pass  | known  | n/a   |
| A feddit-core account deleted                                                                  | pass  | pass   | pass  |
| A peer account deleted, with and without its content                                       | pass  | n/a    | n/a   |
| feddit-core edits a community                                                                  | pass  | pass   | pass  |
| The peer edits its community                                                               | pass  | pass   | pass  |
| An edit of a community by someone without authority is refused                             | pass  | pass   | pass  |
| A peer's report opens a report on feddit-core                                                  | pass  | pass   | pass  |
| A forwarded feddit-core report reaches the peer                                                | pass  | pass   | pass  |
| A new author's burst of six posts                                                          | pass  | pass   | pass  |

Notes on the _known_ and _n/a_ results:

- **feddit-core moderation on Mbin**: Mbin does not apply the undo of a removal.
- **Peer moderation from PieFed**: PieFed does not federate the lifting of a community ban.
- **Peer moderation from Mbin**: a moderator's trash applies on feddit-core as a removal, but Mbin sends nothing when it is restored.
- **Peer site ban from PieFed**: PieFed sends site bans only to servers whose NodeInfo names certain threadiverse software, and feddit-core is not among them.
- **feddit-core site-bans a Lemmy user**: Lemmy answers the `Block` and its `Undo` with a 400 by design (a remote server's site ban cannot affect a user's home instance). The ban still holds on feddit-core.
- **n/a on Mbin**: the test accounts are bots driven through Mbin's API, which cannot downvote or be made feddit-core moderators, and the test clients have no admin rights for a site ban on Mbin. PieFed and Mbin delete accounts only outside their API.
- **Burst of posts on PieFed**: PieFed answers 200 to all six posts from a new remote author but shows only some of them on the first day.

## Also checked

- **feddit-core's own endpoints**: WebFinger by name and by URL, NodeInfo, 410 Tombstones, delivery to an inbox URL with a query string, and signed GETs.
- **Delivery behaviour**: a 400 is final on the first attempt; a 503 is retried about ten seconds later; a redirect is not followed; an actor whose inbox is a private or loopback address is refused when its key is looked up, and nothing is ever sent there; a post made while the worker is down is delivered when it returns; a delivery in flight when the worker is killed is sent again once its lease runs out.
- **Authorization**: sixteen forged or misattributed activities, signed by a scripted peer through the real inbox, each refused with the expected reason and no change of state.
- **Follow resend**: an unanswered `Follow` is sent again with a fresh id after 5 and 15 minutes (a slow test, last run before 2026-11-10).
- **Mastodon-like followers**: a scripted peer that names itself Mastodon in NodeInfo receives `Announce(Page)` and never `Announce(Create(Page))`; a deleted post's boost is withdrawn with `Undo(Announce)` and the author's `Delete`; a mentioned person who follows nothing receives the author's `Create` and later `Delete`. This checks feddit-core's side only: no Mastodon server is run.
- **Signatures**: unit tests check feddit-core's signatures with an independent implementation (Fedify, used in tests only) and check that feddit-core verifies that implementation's signatures.

## Not covered

- Mastodon, Pleroma and the other microblogging servers, Lemmy 1.0 and kbin.
- Real TLS, DNS, CDNs or rate-limiting proxies in front of a server.
- Large crowds: backfill of a large community, fan-out to many followers on one server.
- Retries that take hours, beyond unit tests of the schedule.
- Media, link previews and email.
