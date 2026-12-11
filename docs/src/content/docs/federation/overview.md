---
title: Overview
description: How feddit-core federates over ActivityPub, with its actors, addresses, the community relay and what crosses servers.
sidebar:
  order: 0
---

feddit-core federates over ActivityPub in the dialect Lemmy 0.19 speaks, because every threadiverse server reads it. It is tested against Lemmy, PieFed and Mbin (see [Compatibility](/federation/compatibility/)).

This section is reference for developers of other fediverse software and for operators debugging federation with a feddit-core server. It assumes you know ActivityPub and HTTP Signatures. All hosts in examples are invented.

## Actors

| Actor        | Type          | Id                                   | Page          |
| ------------ | ------------- | ------------------------------------ | ------------- |
| A person     | `Person`      | `https://example.social/ap/u.<name>` | `/u/<name>`   |
| A community  | `Group`       | `https://example.social/ap/c.<name>` | `/c/<name>`   |
| The instance | `Application` | `https://example.social/`            | the home page |

- Names are unique across people and communities on one server, case aside, so one name is one actor.
- The instance actor is named after the host. It signs the document fetches feddit-core makes and is the `target` of a site ban.
- feddit-core's people follow communities, not other people. Only communities take followers.
- Remote bots arrive as `Service` actors and are stored as bot accounts.
- An instance that migrated to feddit-core from other software can keep its earlier actor ids, such as `/u/<name>` and `/c/<name>`, with their collections below them. Always use the id an actor document gives, never one rebuilt from a name.

## Addressing

- `@name@example.social` is a person, `!name@example.social` a community. Both resolve through [WebFinger](/federation/endpoints/#webfinger).
- When feddit-core resolves a handle, the actor it finds must have the handle's name (case aside) and the sigil's kind: `@` a `Person` or `Service`, `!` a `Group`. The actor may live on another host than the handle's.
- A post or comment that mentions a remote person feddit-core already holds carries a `Mention` tag and puts that person in `cc`. A mentioned community is tagged but never addressed, since an activity sent to a community's inbox reads as a post to it. A mention of an actor feddit-core does not hold stays plain text.

## The community relay

A community is the hub of everything that happens in it, as in Lemmy (FEP-1b12):

1. A member's activity (a post, comment, vote, edit, deletion or a moderator's action) goes to the community.
2. For a community hosted on feddit-core, the activity is applied and the community sends `Announce(<activity>)` to each follower server, skipping the server the activity came from. A relayed remote activity is embedded byte for byte as it was received.
3. For a remote community, a feddit-core member's activity goes to that community's inbox, and the community's own server announces it.

feddit-core accepts content in a remote community when the community announces it. It also accepts a `Create`, `Update` or `Delete` sent straight from the community's own host, addressed to the community, when someone on feddit-core follows it (Mbin delivers this way). An author on any other host still needs the community's `Announce`.

Followers whose server runs Mastodon-like software get a different, smaller set of activities; see [Delivery](/federation/delivery/).

## What federates

| Federated                                                            | Not federated                                                                |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Posts (text, link, image) and nested comments                        | Private messages                                                             |
| Edits, deletions and restorations of posts                           | Polls (`Question` is skipped)                                                |
| Comment creation, edits and deletion                                 | An author's restoration of a deleted comment (not sent; received ones apply) |
| Upvotes and downvotes (`Like`, `Dislike`) and their undo             | Boosts by people (`Announce` by a `Person` is ignored)                       |
| Follows of communities                                               | Follows of people                                                            |
| Profile and community edits                                          | Followers-only or direct posts and comments, in either direction             |
| Moderation: removal, restoration, lock, pin, bans, moderator changes | NSFL content from other servers, and NSFW content unless the admin allows it |
| Site bans and account deletion                                       | Media files themselves (only their URLs travel)                              |
| Reports (`Flag`), in and out                                         |                                                                              |

feddit-core stores and relays public content only: a post or comment must name the Public collection in `to` or `cc` at every layer that carries it.

## The pages in this section

- [Compatibility](/federation/compatibility/): tested servers, versions and results.
- [Endpoints](/federation/endpoints/): every path served, WebFinger and NodeInfo.
- [Supported activities](/federation/supported-activities/): what feddit-core accepts and what it sends.
- [Objects and signing](/federation/objects-and-signing/): JSON shapes and HTTP signatures.
- [Delivery](/federation/delivery/): how and when feddit-core sends, and its retries.
- [Inbox and refusals](/federation/inbox-and-refusals/): status codes, limits and why an activity changes nothing.
- [Known quirks](/federation/known-quirks/): behaviours of other servers that affect federation with feddit-core.
