---
title: Inbox and refusals
description: What feddit-core's inbox answers, its limits, and the reasons an accepted activity can still change nothing.
sidebar:
  order: 6
---

An inbox `POST` is handled in two steps. The inbox checks the signature, stores the exact bytes and answers at once. A worker then applies the activity a moment later. A `202` therefore means _stored_, not _applied_.

## Status codes

| Status | Body (plain text), for example                                                                                 | Meaning                                                                                                                                                                         |
| ------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `202`  | empty, or a short note                                                                                         | Stored for processing, or a repeat of something already received                                                                                                                |
| `400`  | `not an activity`, `the body is not UTF-8 JSON`, `the activity id is too long`                                 | Not a JSON object with a string `type` and an `actor`; not strict UTF-8; `type` over 64 characters or `id` over 2,048                                                           |
| `401`  | `signature: <reason>`                                                                                          | The signature failed; see below                                                                                                                                                 |
| `403`  | `this instance is blocked here`                                                                                | The admin has blocked the sender's server. Nothing is stored                                                                                                                    |
| `413`  | `the body is larger than 512 KiB`                                                                              | Too large, by `Content-Length` or as counted while a chunked body streams in                                                                                                    |
| `429`  | `slow down`, `too many bytes this hour`, `too much of yours is waiting to be processed`                        | Over a limit below. Sent with `Retry-After: 300`                                                                                                                                |
| `503`  | `the inbox is paused`, `the inbox is paused for your instance`, `federation is paused here`, `try again later` | The inbox is paused for everyone or for the sender's server, federation is switched off while the signer's key must be fetched, or storage failed. Sent with `Retry-After: 300` |

The inbox never answers `410` (which peers read as "this actor is gone"), `418` or `500`. Every answer that is worth retrying is a `429` or `503` with `Retry-After`.

### Signature failures

The text after `signature:` in a `401`:

| Reason                                 | Cause                                                                                                                                                                                                             |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `missing`                              | No `Signature` header                                                                                                                                                                                             |
| `malformed`                            | No `keyId` or `signature`, or a `keyId` that is not a URL; an algorithm other than `rsa-sha256` or `hs2019`; the signed headers lack `(request-target)`, `host`, `date` or `digest`; or a signed header is absent |
| `expired`                              | `Date` is missing or more than an hour from the server's clock                                                                                                                                                    |
| `digest`                               | `Digest` is missing, has no `SHA-256` value, or does not match the body                                                                                                                                           |
| `key_unknown`                          | The key could not be found or fetched, or the actor document failed its checks                                                                                                                                    |
| `invalid`                              | The signature does not verify, or the key is not RSA of at least 2048 bits                                                                                                                                        |
| `the key does not belong to the actor` | The key's owner is not the activity's `actor`                                                                                                                                                                     |

How keys are found is described under [Key discovery](/federation/objects-and-signing/#key-discovery).

### Repeats

The same body from the same signer, or an activity `id` already received from that signer, within an hour, is answered `202` and not stored again. A repeat costs none of the sender's allowance, so a retry of a request that got no answer is never told to slow down.

## Limits

| Limit                                             | Value           |
| ------------------------------------------------- | --------------- |
| Body size                                         | 512 KiB         |
| Requests per signing actor                        | 300 a minute    |
| Requests per sending server (all its actors)      | 1,200 a minute  |
| Bytes waiting to be processed, per signing actor  | 8 MiB           |
| Bytes waiting to be processed, per sending server | 32 MiB          |
| Bytes stored per sending server                   | 128 MiB an hour |
| Activities read from one batched `Announce`       | 200             |

Request limits are counted after the signature verifies, so only a server's own keys spend its allowance. Looking up a signer's key, for a signer not yet known or a known one whose key must be fetched again, is limited separately, per client address and per host named in the `keyId`, and a request over that limit is answered `429`.

## Processing

Each stored activity is classified, mapped and authorized, with any fetches it needs done first, then applied in one transaction. It ends in one of three states, recorded on the receiving server:

- **applied**;
- **skipped**, with a reason (below): the activity was valid but changes nothing;
- **failed**: the document cannot be read (a wrong shape, a URL that is not `https`, activities nested more than three deep). It is never retried.

A temporary failure, such as a peer that is down while feddit-core fetches something the activity needs, is retried with a growing wait (from 30 seconds, doubling, at most an hour) and fails after eight tries.

An activity that names an object feddit-core does not hold yet is skipped as `target.missing` and applied again when the object arrives. feddit-core may fetch the missing object itself.

The reason is not sent back to the peer: it is recorded on the receiving feddit-core server against the stored activity. If your server sees a `202` but nothing happens on feddit-core, one of the reasons below applies.

## Skip reasons

### Origin and authorship

| Reason                     | Meaning                                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `activity.origin_mismatch` | The activity id and its actor are on different origins                                                                        |
| `object.origin_mismatch`   | A created or updated object is not on its author's origin, or an actor document's id, endpoints and key are not on one origin |
| `object.author_mismatch`   | The object is attributed to someone other than the activity's actor                                                           |
| `embedded.actor_mismatch`  | An `Undo` reverses another actor's activity                                                                                   |
| `embedded.unverifiable`    | An announced activity from another origin could not be read from that origin, or does not match what was announced            |
| `actor.unresolvable`       | An actor the activity names could not be fetched or is not a valid actor                                                      |
| `actor.id_mismatch`        | An actor the activity names is served under another id                                                                        |
| `actor.group_cannot_act`   | A community authored a post, comment, vote or report: its `Announce` must wrap a person's activity                            |
| `echo.own_activity`        | One of feddit-core's own activities coming back through a relay                                                                   |
| `peer.blocked`             | The activity's actor is on a server the admin has blocked: blocked after the request was stored, or carried in an `Announce`  |

### Communities and announces

| Reason                         | Meaning                                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `community.unannounced`        | Content in a remote community that neither arrived in its `Announce` nor came from its own host       |
| `community.mismatch`           | The activity claims a community other than the one its target belongs to, or an `Update` moves a post |
| `mod.announce_mismatch`        | Announced by a community other than the one that owns the target                                      |
| `announce.person`              | An `Announce` by a person: a boost, ignored                                                           |
| `announce.bare_iri`            | An `Announce` of a bare IRI                                                                           |
| `announce.nested`              | An `Announce` of an `Announce`                                                                        |
| `announce.empty`               | A batched `Announce` with no members                                                                  |
| `announce.unfollowed`          | Nobody on feddit-core follows the announcing community                                                    |
| `community.delete_unsupported` | A `Delete` of a whole community by anyone but the community                                           |

### Content

| Reason                    | Meaning                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| `content.not_public`      | The post or comment, or an activity carrying it, is not addressed to Public                        |
| `content.nsfw_rejected`   | NSFL content, or NSFW content while the server does not accept it from other servers (the default) |
| `note.no_local_community` | A Note that replies to nothing and is not addressed to a community on this server                  |
| `object.unsupported`      | An object type feddit-core does not store (it stores `Page`, `Article`, `Video` and `Note`)            |
| `object.exists`           | The object is already stored (a repeated `Create`)                                                 |
| `parent.mismatch`         | An `Update` of a comment names a different parent                                                  |
| `type.question`           | A poll                                                                                             |
| `type.unhandled`          | An activity type feddit-core does not read                                                             |
| `duplicate`               | Another copy of this activity was applied already, for example directly and through an `Announce`  |
| `target.missing`          | The object is not stored here yet                                                                  |
| `target.deleted`          | The object or actor was already deleted                                                            |

### Follows, actors and votes

| Reason                      | Meaning                                                                         |
| --------------------------- | ------------------------------------------------------------------------------- |
| `follow.target_unsupported` | A `Follow` of anything but a local community                                    |
| `accept.unverifiable`       | An `Accept` that names its `Follow` by IRI only                                 |
| `actor.unknown`             | An `Update` of an actor this server does not hold                               |
| `actor.update_unauthorized` | An actor `Update` from someone other than the actor or its announcing community |
| `delete.target_unsupported` | A `Delete` of an actor by anyone but that actor                                 |
| `vote.unchanged`            | The voter already has this vote, or has none to take back                       |
| `undo.unsupported`          | An `Undo` of something feddit-core does not undo                                    |

### Moderation and reports

| Reason                        | Meaning                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------- |
| `moderators.local_collection` | An `Add` or `Remove` on the moderators of a community hosted on feddit-core       |
| `moderators.unreachable`      | The community's moderators collection could not be read                       |
| `collection.unknown`          | The `target` is a collection feddit-core does not read                            |
| `collection.mismatch`         | The `target` is not the featured collection of the post's community           |
| `block.expired`               | The ban had already ended when it arrived                                     |
| `ban.origin_mismatch`         | A site ban of someone on another server, or with a `target` on another server |
| `report.not_local`            | A report about something not hosted on this server                            |

Besides these, feddit-core's own permission checks can refuse an activity with their reasons, such as `community.banned` (the actor is banned from the community), `auth.site_banned` (banned from this server) or `post.locked` (a comment on a locked post). A removal, lock, pin or ban from someone who does not moderate the community is refused this way.
