---
title: Endpoints
description: The ActivityPub, WebFinger and NodeInfo endpoints feddit-core serves, and what each returns.
sidebar:
  order: 2
---

Every document is built from the database when it is asked for. Paths below are relative to the server's origin, `https://example.social` in the examples.

## Paths

| Path                             | Methods   | Returns                                                                                        |
| -------------------------------- | --------- | ---------------------------------------------------------------------------------------------- |
| `/`                              | GET, HEAD | The instance actor (`Application`), when `Accept` prefers ActivityPub JSON; else the home page |
| `/ap/u.<name>`, `/ap/c.<name>`   | GET, HEAD | A person (`Person`) or a community (`Group`)                                                   |
| `/u/<name>`, `/c/<name>`         | GET, HEAD | The same actor document, when `Accept` prefers ActivityPub JSON; else the HTML page            |
| `<actor>/followers`              | GET, HEAD | `Collection` with `totalItems` (accepted followers) and an empty `items`                       |
| `<actor>/outbox`                 | GET, HEAD | `OrderedCollection`; for a community, `Create` activities of its 20 newest live local posts    |
| `<community>/featured`           | GET, HEAD | `OrderedCollection` of the community's pinned local posts, as `Page` objects, newest first     |
| `<community>/moderators`         | GET, HEAD | `OrderedCollection` of moderator ids, owners first                                             |
| `/ap/post/<uuid>`                | GET, HEAD | A local post as a `Page`, or a `410` Tombstone                                                 |
| `/ap/comment/<uuid>`             | GET, HEAD | A local comment as a `Note`, or a `410` Tombstone                                              |
| `/ap/activity/<uuid>`            | GET, HEAD | An activity feddit-core sent, as it was stored, or a `410` Tombstone                               |
| `/inbox`                         | POST      | The shared inbox                                                                               |
| `<actor>/inbox`                  | POST      | A person's or community's own inbox; it is processed exactly like the shared one               |
| `/.well-known/webfinger`         | GET, HEAD | A JRD; see [WebFinger](#webfinger)                                                             |
| `/.well-known/nodeinfo`          | GET, HEAD | The NodeInfo discovery document                                                                |
| `/nodeinfo/2.0`, `/nodeinfo/2.1` | GET, HEAD | NodeInfo                                                                                       |

An instance that migrated to feddit-core from other software may also serve its imported instance actor at `/actor`, with `/actor/inbox` and `/actor/outbox`, when that was the actor's id before.

`<actor>` is the actor's id. Only the collections an actor document advertises are served: a person has no `featured` or `moderators`, and the instance actor's `outbox` is `/outbox`.

## Content negotiation

- `/`, `/u/<name>` and `/c/<name>` (and `/actor`, where it is the instance actor's id) are both pages and actors. The actor document is served when `Accept` names `application/activity+json` or `application/ld+json` with a quality at least as high as `text/html`'s. Otherwise the HTML page is served. These responses carry `Vary: Accept`.
- Every other ActivityPub path above answers JSON whatever the `Accept` header says.
- Documents are served as `application/activity+json; charset=utf-8` with `Cache-Control: public, max-age=60`.
- Every top-level document carries Lemmy's context: `["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"]`. Tombstones use the ActivityStreams context only.

## Status codes

| Status | When                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------------------- |
| `200`  | The document                                                                                          |
| `404`  | No such document. On a page path (`/u/<name>`, `/c/<name>`) the HTML not-found page is served instead |
| `405`  | A method the path does not take; inboxes answer with `Allow: POST`, documents with `Allow: GET, HEAD` |
| `410`  | A post, comment or activity that is no longer servable, with a Tombstone                              |
| `503`  | An unexpected failure, such as a database outage, with `Retry-After: 60`                              |

No actor, inbox, WebFinger or NodeInfo path ever answers `410`, `418` or `500`. A deleted local actor is still served, with its profile scrubbed; peers learn of the deletion from its `Delete`. The inbox's own answers are listed in [Inbox and refusals](/federation/inbox-and-refusals/).

### Tombstones

A post is servable while it is neither deleted nor removed and its community is neither deleted nor removed. A comment also needs its post to be servable. Otherwise its id answers `410`:

```json
{
  "@context": "https://www.w3.org/ns/activitystreams",
  "type": "Tombstone",
  "id": "https://example.social/ap/post/0b7c6a52-3f1e-4d8a-9c55-2e6f1a9d4b10",
  "formerType": "Page",
  "deleted": "2026-11-20T08:30:00.000Z"
}
```

`deleted` is present when the item itself was deleted, and absent when it was removed or is gone with its post or community. A `Create`, `Update` or `Announce` that carried content that is no longer servable answers the same Tombstone at its own id, with `formerType` set to the activity's type. A `Delete`, `Undo`, vote, follow or profile update names content without carrying it and stays served. A `Flag` is never served.

### Collections

The outbox lists only posts written on this server, rebuilt from the posts as they are now, so it shows edits and drops what was deleted or removed. A person's and the instance actor's outboxes are empty, as is the outbox of a deleted or removed community. `totalItems` on a community's outbox counts all its live local posts, while `orderedItems` holds at most 20.

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "type": "Collection",
  "id": "https://example.social/ap/c.gardening/followers",
  "totalItems": 214,
  "items": []
}
```

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "type": "OrderedCollection",
  "id": "https://example.social/ap/c.gardening/moderators",
  "orderedItems": ["https://example.social/ap/u.rowan", "https://example.social/ap/u.sam"]
}
```

## WebFinger

`GET /.well-known/webfinger?resource=<resource>`, optionally with one or more `rel=` parameters to narrow the links.

- `resource` is required (`400` without it). It may be `acct:<name>@<host>` or the `https` URL of a local actor or of its page.
- `<name>` matches case-insensitively. The host must be this server's.
- A person, a community and the instance actor (whose name is the host) all resolve. A deleted account does not.
- Answers `application/jrd+json; charset=utf-8` with `Access-Control-Allow-Origin: *`, or `404` when nothing matches.

The links are Lemmy's: a profile page for people and communities, and a `self` link whose properties carry the ActivityStreams type.

```json
{
  "subject": "acct:gardening@example.social",
  "aliases": ["https://example.social/c/gardening", "https://example.social/ap/c.gardening"],
  "links": [
    {
      "rel": "http://webfinger.net/rel/profile-page",
      "type": "text/html",
      "href": "https://example.social/c/gardening"
    },
    {
      "rel": "self",
      "type": "application/activity+json",
      "href": "https://example.social/ap/c.gardening",
      "properties": { "https://www.w3.org/ns/activitystreams#type": "Group" }
    }
  ]
}
```

For the instance actor the subject is `acct:example.social@example.social` and only the `self` link is given.

## NodeInfo

`/.well-known/nodeinfo` lists both versions:

```json
{
  "links": [
    { "rel": "http://nodeinfo.diaspora.software/ns/schema/2.0", "href": "https://example.social/nodeinfo/2.0" },
    { "rel": "http://nodeinfo.diaspora.software/ns/schema/2.1", "href": "https://example.social/nodeinfo/2.1" }
  ]
}
```

`/nodeinfo/2.1` (2.0 is the same without `software.repository`):

```json
{
  "version": "2.1",
  "software": { "name": "feddit-core", "version": "0.1.0", "repository": "https://github.com/dorufin/feddit-core" },
  "protocols": ["activitypub"],
  "services": { "inbound": [], "outbound": [] },
  "openRegistrations": false,
  "usage": {
    "users": { "total": 1250, "activeMonth": 310, "activeHalfyear": 720 },
    "localPosts": 8400,
    "localComments": 51200
  },
  "metadata": { "nodeName": "Example Social", "nodeDescription": "A place to talk about gardens." }
}
```

- `software.name` is `feddit-core`; match on it to recognise a feddit-core server.
- `openRegistrations` is currently always `false`.
- `users.total` counts local people with an account; `activeMonth` and `activeHalfyear` count those who used a signed-in session, posted or commented in the last 30 and 182 days. `localPosts` and `localComments` count live local content.
- `metadata.nodeName` is the instance actor's display name, or the host when it has none. `metadata.nodeDescription` is the site's description, an empty string when it has none. It is sent from the next release; until then it is absent.
- The documents are cached for one minute. Responses carry `Access-Control-Allow-Origin: *`, and the versioned documents are served as `application/json` with the schema's `profile`. Any other version answers `404`.
