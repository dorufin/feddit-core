---
title: Objects and signing
description: The JSON shapes of the actors, posts, comments and activities feddit-core sends, and how its HTTP requests are signed.
sidebar:
  order: 4
---

feddit-core sends the same documents it serves: what a peer fetches by id matches what it was delivered. The examples are complete documents as feddit-core builds them, with invented hosts, ids and keys.

## Conventions

- **Context.** Every top-level document carries `["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"]`. Embedded objects and activities carry none. feddit-core never compacts or expands JSON-LD; it reads compact terms by name.
- **Arrays.** `to`, `cc`, `attachment` and `orderedItems` are always arrays, even with one item or none. Inbound, a single value and an array are read alike, and the Public collection is recognised as the full IRI, `as:Public` or `Public`.
- **Absent fields.** A field with no value is left out rather than sent as `null`.
- **Times** are ISO 8601 in UTC with milliseconds, such as `2026-11-18T14:02:11.000Z`.
- **Text.** `content` is HTML with `mediaType: "text/html"`; `source` carries the Markdown the author wrote, when there is one.
- **Language** is `{ "identifier": <ISO 639 code>, "name": <the language's own name> }`. Inbound, a `contentMap` with a single key is read as the language too.
- **URLs.** Ids, inboxes, collections, keys and addresses must be `https`; a document naming another scheme there is refused. A link or preview image in another scheme (such as `javascript:` or `data:`) is dropped and the post still arrives.

## Person

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "type": "Person",
  "id": "https://example.social/ap/u.rowan",
  "preferredUsername": "rowan",
  "inbox": "https://example.social/ap/u.rowan/inbox",
  "outbox": "https://example.social/ap/u.rowan/outbox",
  "followers": "https://example.social/ap/u.rowan/followers",
  "publicKey": {
    "id": "https://example.social/ap/u.rowan#main-key",
    "owner": "https://example.social/ap/u.rowan",
    "publicKeyPem": "-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAexample\n-----END PUBLIC KEY-----\n"
  },
  "name": "Rowan",
  "summary": "<p>Growing tomatoes on a balcony.</p>",
  "source": { "content": "Growing tomatoes on a balcony.", "mediaType": "text/markdown" },
  "icon": { "type": "Image", "url": "https://example.social/media/avatars/rowan.webp" },
  "endpoints": { "sharedInbox": "https://example.social/inbox" },
  "discoverable": true,
  "indexable": true,
  "published": "2026-10-02T09:15:00.000Z"
}
```

- `icon` is the avatar and `image` the banner, each present only when set. `updated` is present when set.
- `discoverable` and `indexable` are always sent. Inbound, their absence reads as `true`.
- Inbound, a `Service` is read with the same fields and stored as a bot.
- The instance actor is an `Application` at `https://example.social/` with `preferredUsername` set to the host, its key at `https://example.social/#main-key`, and `/inbox` and `/outbox` at the root.

## Community

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "type": "Group",
  "id": "https://example.social/ap/c.gardening",
  "preferredUsername": "gardening",
  "inbox": "https://example.social/ap/c.gardening/inbox",
  "outbox": "https://example.social/ap/c.gardening/outbox",
  "followers": "https://example.social/ap/c.gardening/followers",
  "publicKey": {
    "id": "https://example.social/ap/c.gardening#main-key",
    "owner": "https://example.social/ap/c.gardening",
    "publicKeyPem": "-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAexample\n-----END PUBLIC KEY-----\n"
  },
  "name": "Gardening",
  "summary": "<p>Everything that grows.</p>",
  "source": { "content": "Everything that grows.", "mediaType": "text/markdown" },
  "sensitive": false,
  "nsfl": false,
  "attributedTo": "https://example.social/ap/c.gardening/moderators",
  "postingRestrictedToMods": false,
  "featured": "https://example.social/ap/c.gardening/featured",
  "endpoints": { "sharedInbox": "https://example.social/inbox" },
  "language": [{ "identifier": "en", "name": "English" }],
  "discoverable": true,
  "indexable": true,
  "published": "2026-09-14T12:00:00.000Z",
  "updated": "2026-11-01T18:40:00.000Z"
}
```

- `attributedTo` is the moderators collection, as in Lemmy. Inbound, feddit-core also reads it from `moderators` (Mbin, PieFed).
- `nsfl` and `postingWarning` (when set) come from PieFed's vocabulary.
- `language` lists the community's languages; it is empty when none are set.

## Post

A post is a `Page`, addressed to the community and Public.

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "type": "Page",
  "id": "https://example.social/ap/post/0b7c6a52-3f1e-4d8a-9c55-2e6f1a9d4b10",
  "attributedTo": "https://example.social/ap/u.rowan",
  "to": ["https://example.social/ap/c.gardening", "https://www.w3.org/ns/activitystreams#Public"],
  "name": "First tomatoes of the year",
  "cc": [],
  "content": "<p>Planted in March, picked today.</p>",
  "mediaType": "text/html",
  "source": { "content": "Planted in March, picked today.", "mediaType": "text/markdown" },
  "attachment": [
    {
      "type": "Image",
      "url": "https://example.social/media/posts/tomatoes.webp",
      "mediaType": "image/webp",
      "name": "Six red tomatoes on a wooden table"
    }
  ],
  "sensitive": false,
  "nsfl": false,
  "commentsEnabled": true,
  "stickied": false,
  "language": { "identifier": "en", "name": "English" },
  "published": "2026-11-18T14:02:11.000Z",
  "audience": "https://example.social/ap/c.gardening"
}
```

- **Attachment.** A link post carries `{ "href": <url>, "type": "Link" }`, with `mediaType` when known. When the link is an image, it is an `Image` with `url`, `mediaType` and the alt text in `name`. A text post has `"attachment": []`.
- **Preview.** `image` (`{ "type": "Image", "url": ... }`) is the link's preview picture, when there is one.
- **Lock and pin.** `commentsEnabled` and `stickied` are always sent. Inbound, feddit-core ignores both, present or absent: a post is locked or pinned only by a `Lock` or an `Add` to the featured collection, as Lemmy 0.19 federates them, so an author's own document cannot lock or pin a post.
- **Edits** add `updated`.
- **Mentions** add a `tag` array of `{ "type": "Mention", "href": <actor id>, "name": "@name@host" }` (or `!name@host` for a community), and mentioned remote people join `cc`.

## Comment

A comment is a `Note`, addressed to Public with the community in `cc`. `inReplyTo` is the post for a top-level comment, or the parent comment.

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "type": "Note",
  "id": "https://example.social/ap/comment/7d2e4f1a-8b3c-4e5d-a6f7-1c2b3a4d5e6f",
  "attributedTo": "https://example.social/ap/u.sam",
  "to": ["https://www.w3.org/ns/activitystreams#Public"],
  "cc": ["https://example.social/ap/c.gardening"],
  "content": "<p>Which variety?</p>",
  "inReplyTo": "https://example.social/ap/post/0b7c6a52-3f1e-4d8a-9c55-2e6f1a9d4b10",
  "mediaType": "text/html",
  "source": { "content": "Which variety?", "mediaType": "text/markdown" },
  "language": { "identifier": "en", "name": "English" },
  "published": "2026-11-18T15:20:45.000Z",
  "distinguished": false,
  "audience": "https://example.social/ap/c.gardening",
  "attachment": []
}
```

## Activities

### Create, announced

A new post in a community hosted on feddit-core reaches a threadiverse follower as the community's `Announce` of the author's `Create`:

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "id": "https://example.social/ap/activity/5a1f0c3e-2d4b-4c6a-8e9f-0a1b2c3d4e5f",
  "type": "Announce",
  "actor": "https://example.social/ap/c.gardening",
  "to": ["https://www.w3.org/ns/activitystreams#Public"],
  "cc": ["https://example.social/ap/c.gardening/followers"],
  "object": {
    "id": "https://example.social/ap/activity/c4d5e6f7-0819-4a2b-9c3d-4e5f60718293",
    "type": "Create",
    "actor": "https://example.social/ap/u.rowan",
    "to": ["https://www.w3.org/ns/activitystreams#Public"],
    "cc": ["https://example.social/ap/c.gardening"],
    "audience": "https://example.social/ap/c.gardening",
    "object": {
      "type": "Page",
      "id": "https://example.social/ap/post/9e1d2c3b-4a5f-4e6d-8c7b-0a1f2e3d4c5b",
      "attributedTo": "https://example.social/ap/u.rowan",
      "to": ["https://example.social/ap/c.gardening", "https://www.w3.org/ns/activitystreams#Public"],
      "name": "Seed swap on Saturday",
      "cc": [],
      "content": "<p>Bring what you saved last autumn.</p>",
      "mediaType": "text/html",
      "source": { "content": "Bring what you saved last autumn.", "mediaType": "text/markdown" },
      "attachment": [],
      "sensitive": false,
      "nsfl": false,
      "commentsEnabled": true,
      "stickied": false,
      "published": "2026-11-18T14:02:11.000Z",
      "audience": "https://example.social/ap/c.gardening"
    }
  }
}
```

`Update`, `Delete` and votes are announced the same way. A remote server's activity relayed by a feddit-core community is embedded exactly as it was received, `@context` included.

### Addressing per activity

| Activity                                                       | `to`                      | `cc`                      | `audience`                       |
| -------------------------------------------------------------- | ------------------------- | ------------------------- | -------------------------------- |
| `Create`, `Update`, `Delete`, `Lock`, `Add`, `Remove`, `Block` | Public                    | the community             | the community                    |
| `Like`, `Dislike`                                              |                           |                           | the community                    |
| `Follow`                                                       | the followee              |                           |                                  |
| `Accept`                                                       | the follower              |                           |                                  |
| `Announce`                                                     | Public                    | the community's followers |                                  |
| `Flag`                                                         | the community             |                           | the community                    |
| `Undo`                                                         | as the activity it undoes | as the activity it undoes | the community, when there is one |

An activity that belongs to no community (a profile `Update`, an account `Delete`, a site ban) is sent to Public with an empty `cc` and no `audience`.

### Votes and follows

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "id": "https://example.social/ap/activity/1e2d3c4b-5a69-4788-9a0b-c1d2e3f40516",
  "type": "Like",
  "actor": "https://example.social/ap/u.sam",
  "audience": "https://other.example/c/plants",
  "object": "https://other.example/post/4411"
}
```

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "id": "https://example.social/ap/activity/9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a",
  "type": "Accept",
  "actor": "https://example.social/ap/c.gardening",
  "to": ["https://other.example/u/kim"],
  "object": {
    "id": "https://other.example/activities/follow/8c1b",
    "type": "Follow",
    "actor": "https://other.example/u/kim",
    "object": "https://example.social/ap/c.gardening"
  }
}
```

An `Undo` of a vote embeds the original `Like` or `Dislike` under its own id. An `Undo(Follow)` embeds the `Follow` it takes back.

## Moderation activities

These are sent by the moderator and announced by the community. The reason is in `summary` when the moderation log entry is public, and left out otherwise.

**Removal** (a `Delete` by someone other than the author):

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "id": "https://example.social/ap/activity/2b3c4d5e-6f70-4182-93a4-b5c6d7e8f901",
  "type": "Delete",
  "actor": "https://example.social/ap/u.sam",
  "to": ["https://www.w3.org/ns/activitystreams#Public"],
  "cc": ["https://example.social/ap/c.gardening"],
  "audience": "https://example.social/ap/c.gardening",
  "object": "https://other.example/post/4411",
  "summary": "Off topic"
}
```

A restoration is `Undo` embedding that `Delete`. The author's own deletion has the same shape without `summary`, and an account deletion has the person as both `actor` and `object` with `"removeData": false`, since a deleted feddit-core account keeps its posts and comments.

**Lock** and **pin**:

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "id": "https://example.social/ap/activity/3c4d5e6f-7081-4293-a4b5-c6d7e8f90a12",
  "type": "Lock",
  "actor": "https://example.social/ap/u.sam",
  "to": ["https://www.w3.org/ns/activitystreams#Public"],
  "cc": ["https://example.social/ap/c.gardening"],
  "audience": "https://example.social/ap/c.gardening",
  "object": "https://example.social/ap/post/0b7c6a52-3f1e-4d8a-9c55-2e6f1a9d4b10"
}
```

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "id": "https://example.social/ap/activity/4d5e6f70-8192-43a4-b5c6-d7e8f90a1b23",
  "type": "Add",
  "actor": "https://example.social/ap/u.sam",
  "to": ["https://www.w3.org/ns/activitystreams#Public"],
  "cc": ["https://example.social/ap/c.gardening"],
  "audience": "https://example.social/ap/c.gardening",
  "object": "https://example.social/ap/post/0b7c6a52-3f1e-4d8a-9c55-2e6f1a9d4b10",
  "target": "https://example.social/ap/c.gardening/featured"
}
```

Unpinning is `Remove` with the same `target`. Adding or removing a moderator is `Add` or `Remove` with the person as `object` and the `moderators` collection as `target`. Unlocking is `Undo(Lock)`.

**Ban** (`Block` with the community as `target`):

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "id": "https://example.social/ap/activity/5e6f7081-92a3-44b5-c6d7-e8f90a1b2c34",
  "type": "Block",
  "actor": "https://example.social/ap/u.sam",
  "to": ["https://www.w3.org/ns/activitystreams#Public"],
  "cc": ["https://example.social/ap/c.gardening"],
  "audience": "https://example.social/ap/c.gardening",
  "object": "https://other.example/u/spammer",
  "target": "https://example.social/ap/c.gardening",
  "summary": "Repeated spam",
  "removeData": true,
  "expires": "2026-12-18T00:00:00.000Z"
}
```

`expires` is left out for a permanent ban. An unban is `Undo` embedding the `Block`, without `removeData` or `expires` in the embedded copy, as Lemmy sends it. A site ban has `"target": "https://example.social/"` (the instance actor), an empty `cc` and no `audience`, and is sent to each server directly rather than announced.

**Report** (sent only when the reporter forwards it):

```json
{
  "@context": ["https://join-lemmy.org/context.json", "https://www.w3.org/ns/activitystreams"],
  "id": "https://example.social/ap/activity/6f708192-a3b4-45c6-d7e8-f90a1b2c3d45",
  "type": "Flag",
  "actor": "https://example.social/ap/u.rowan",
  "to": ["https://other.example/c/plants"],
  "audience": "https://other.example/c/plants",
  "object": "https://other.example/post/4411",
  "summary": "Spam - Same link posted in five communities"
}
```

## HTTP signatures

feddit-core signs and verifies draft-cavage-http-signatures-12 with RSA keys. It signs each request once and never retries a refused request under a second scheme.

### Requests feddit-core sends

| Request                       | Signed headers                                          | Key                  |
| ----------------------------- | ------------------------------------------------------- | -------------------- |
| Delivery (`POST` to an inbox) | `(request-target) accept content-type date digest host` | the sending actor's  |
| Document fetch (`GET`)        | `(request-target) host date`                            | the instance actor's |

- `algorithm` is `rsa-sha256`. `keyId` is the actor's key id, such as `https://example.social/ap/u.rowan#main-key`.
- `(request-target)` is the method and the complete target, path and query string, so an inbox URL with a query verifies.
- A delivery carries `Digest: SHA-256=<base64>` of the body, `Content-Type` and `Accept` of `application/activity+json`, and `User-Agent: feddit-core/<version> (+https://example.social)`.
- Fetches of actors, objects and collections are signed, for servers that require authenticated fetches, and ask for `application/activity+json, application/ld+json; profile="https://www.w3.org/ns/activitystreams"`. A redirected hop is fetched unsigned. WebFinger and NodeInfo are fetched unsigned.

```http
POST /inbox HTTP/1.1
Host: other.example
Accept: application/activity+json
Content-Type: application/activity+json
Date: Wed, 18 Nov 2026 14:02:12 GMT
Digest: SHA-256=l/vGD/ZAQgF2bzUY44McS1Pi/fuJroMol757JIgbT+U=
Signature: keyId="https://example.social/ap/c.gardening#main-key",algorithm="rsa-sha256",headers="(request-target) accept content-type date digest host",signature="c2lnbmF0dXJlLWJ5dGVzLWV4YW1wbGU="
```

### Requests feddit-core accepts

An inbox `POST` must carry a `Signature` header that:

- covers at least `(request-target)`, `host`, `date` and `digest`;
- names `rsa-sha256` or `hs2019` (read as RSA with SHA-256), or no algorithm;
- has a `Date` within one hour of the server's clock;
- has a `Digest` whose `SHA-256` value matches the body exactly;
- verifies under an RSA key of at least 2048 bits;
- uses a key whose owner is the activity's `actor`.

RFC 9421 signatures and the `(created)` and `(expires)` pseudo-headers are not read: such a request is refused as `missing` or `malformed`. A key belonging to an actor of the receiving server is never accepted.

### Key discovery

- The key is looked up by `keyId` among stored keys first.
- When the key is unknown, or does not verify, the actor is fetched: the `keyId` without its fragment is taken as the actor's id. A key id with no fragment whose document is a key naming an `owner` on its own origin is resolved through that owner, and the key is then taken from the owner's document.
- An actor document is accepted only when its id, endpoints and key share one `https` origin and the key's `owner` is the actor itself. It may be reached through up to three redirects.
- An actor is fetched for its key at most once a minute, whether the fetch worked or not, so a rotated key can take up to a minute to be picked up.
- An account's `Delete` of itself, when the server holds no live copy of the account and its key can no longer be fetched, is answered `202` and ignored, so the sender stops retrying.
