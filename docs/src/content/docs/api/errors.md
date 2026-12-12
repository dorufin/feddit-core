---
title: Errors
description: The error format the API returns and what each error code means.
sidebar:
  order: 4
---

:::note
This arrives in the next release of feddit-core.
:::

## The shape

Every error is a problem document ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)) with the content type `application/problem+json`:

```json
{
  "type": "about:blank",
  "title": "Forbidden",
  "status": 403,
  "detail": "The token's scopes do not include the one the operation needs.",
  "code": "api.scope_missing"
}
```

| Field    | Meaning                                                                        |
| -------- | ------------------------------------------------------------------------------ |
| `type`   | Always `about:blank`.                                                          |
| `title`  | The standard name of the HTTP status.                                          |
| `status` | The HTTP status, repeated.                                                     |
| `detail` | One sentence describing the code, for people. It may be reworded.              |
| `code`   | The reason code. Match on this.                                                |
| `errors` | Only with `form.invalid`: the list of fields the request got wrong. See below. |

`detail` describes the code in general, never your request: an error never repeats a value you sent, and a `500` says nothing about what failed.

## Statuses

| Status | When                                                                                                                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `200`  | Success, with a body.                                                                                                                                                                                 |
| `201`  | Created: the body is the new resource.                                                                                                                                                                |
| `204`  | Success, with no body.                                                                                                                                                                                |
| `400`  | The body is not valid JSON.                                                                                                                                                                           |
| `401`  | No token, or the token was refused. The answer carries `WWW-Authenticate`.                                                                                                                            |
| `403`  | The token lacks the operation's scope, or the account may not do this.                                                                                                                                |
| `404`  | No such operation or thing, or one the account may not see. Also the answer to every request but a CORS preflight while the API is turned off.                                                        |
| `405`  | The path exists but does not take this method. The `Allow` header lists the methods it takes.                                                                                                         |
| `408`  | The request body did not arrive in full within 5 seconds. The connection is closed after the answer.                                                                                                  |
| `409`  | The thing is already in the state asked for, or the request clashes with what exists.                                                                                                                 |
| `413`  | The body is larger than 256 KiB. The connection is closed after the answer.                                                                                                                           |
| `415`  | The body is not `application/json`.                                                                                                                                                                   |
| `422`  | The input does not match what the operation takes (`form.invalid`), or the operation understood it but cannot act on it.                                                                              |
| `429`  | A budget is spent: the request budget, the write budget, the allowance for creating posts, or one shared with the website. Wait for `Retry-After`. See [Rate limits](/api/rate-limits/).              |
| `500`  | The operation failed on the server.                                                                                                                                                                   |
| `503`  | The API is serving as many requests as it may at once, for this account, this address or the whole site: wait for `Retry-After`. Also a lookup on another server that cannot go out or get an answer. |

Each operation's page in the [API reference](/api/reference/) lists the shared error answers it can give: `401`, `403`, `404`, `422`, `429` and `503`, and `408` for a method that takes a body. The pages of the operations that need no token list no `401` or `403`, although a token sent to them is still checked.

Something the account may not see answers `404` with `target.not_found`, the same as something that does not exist, so a `404` does not tell whether a hidden thing exists.

### Answers before the body has arrived

When the API answers a request before it has read the whole body, such as a `408`, a `413`, or a `503` while the site is reading as many bodies as it may, the answer carries `Connection: close` and the server closes the connection after it, so the rest of the body is never read. The same holds for an answer sent before the body is read at all, such as a `401` or a `429`, when the request declares a body larger than 256 KiB or sends one without a `Content-Length`. Send the next request on a new connection; most HTTP clients do this by themselves.

### Refused tokens

Every refused token answers `401`, whatever the reason:

- `auth.required`: the operation needs a token and none was sent. The answer carries `WWW-Authenticate: Bearer`.
- `auth.token_invalid` or `auth.token_expired`: the answer carries `WWW-Authenticate: Bearer error="invalid_token"`.
- `auth.actor_deleted` or `auth.site_banned`: the token's owner has been deleted, or is banned from the site. The answer carries `WWW-Authenticate: Bearer`.

An `Authorization` header with another scheme than `Bearer` counts as a wrong token. A token is checked whenever one is sent, even on the operations that need none.

## Validation errors

When the path parameters, query or body do not match what the operation takes, the answer is `422` with the code `form.invalid` and an `errors` list. Every wrong field is listed, not only the first:

```sh
curl 'https://example.social/api/v1/site?lang=en'
```

```json
{
  "type": "about:blank",
  "title": "Unprocessable Content",
  "status": 422,
  "detail": "The request does not match what the operation takes; `errors` lists each field.",
  "code": "form.invalid",
  "errors": [{ "path": "query", "message": "must be empty" }]
}
```

- `path` names the part of the request and the field in it, joined by dots: `params.id`, `query.limit`, `body.reason`. It is the part alone (`query`, `body`) when the operation takes nothing there.
- `message` says what was expected, such as `must be at most 50` or `must be an integer`. A field the operation does not take reads `must be removed`. Messages are for people and may be reworded.

Text containing the character U+0000 is refused with `422`, since the database cannot store it, and nothing is changed:

- In a post's title, body or link, a comment or a report's details, the answer is `form.invalid` with the field in `errors`, before the post allowance or any budget shared with the website is spent.
- In a moderation action's `reason`, a site ban's or its lifting's `reason`, the `reason` for acting on a server or blocking an image hash, an image's `note` or a hold's `reference`, or an invite's `label`, the answer is `form.invalid` with the field in `errors` and the message `must be text without U+0000`.
- In the `note` for resolving or dismissing reports, or the `explanation` for removing reported content, it is `report.reason_required`.
- In a page's title or body, it is `page.invalid`. In any text of a setting's value, it is `settings.invalid`.
- In a profile or community field, it is `profile.invalid` or `community.invalid`.

## Reason codes

The codes a client is most likely to meet. Operations pass on the same codes the website uses, so others can appear; the status is always in the answer.

### The request and the token

| Code                         | Status | Meaning                                                                                                                    |
| ---------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------- |
| `api.malformed_json`         | 400    | The body is not valid JSON.                                                                                                |
| `auth.required`              | 401    | The operation needs a token and none was sent.                                                                             |
| `auth.token_invalid`         | 401    | The token is malformed, fails its checksum, is unknown or was revoked.                                                     |
| `auth.token_expired`         | 401    | The token has passed its expiry.                                                                                           |
| `auth.actor_deleted`         | 401    | The token's owner has been deleted.                                                                                        |
| `auth.site_banned`           | 401    | The token's owner is banned from this site.                                                                                |
| `api.scope_missing`          | 403    | The token lacks the scope the operation needs.                                                                             |
| `auth.admin_required`        | 403    | The operation needs a site admin, and the token cannot act as one now.                                                     |
| `api.disabled`               | 404    | An admin has turned the API off.                                                                                           |
| `api.not_found`              | 404    | No operation has this path.                                                                                                |
| `api.method_not_allowed`     | 405    | The path does not take this method. See the `Allow` header.                                                                |
| `api.body_timeout`           | 408    | The body did not arrive in full in time.                                                                                   |
| `api.body_too_large`         | 413    | The body is larger than 256 KiB.                                                                                           |
| `api.unsupported_media_type` | 415    | The body is not `application/json`.                                                                                        |
| `form.invalid`               | 422    | The input does not match what the operation takes. See `errors`.                                                           |
| `rate.limited`               | 429    | A budget is spent: the request budget, the write budget, the allowance for creating posts, or one shared with the website. |
| `api.internal`               | 500    | The operation failed on the server.                                                                                        |
| `api.busy`                   | 503    | The API is serving as many requests as it may at once, for this account, this address or the whole site.                   |

### What the account may do

| Code                                 | Status | Meaning                                                                                                               |
| ------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------- |
| `auth.email_unverified`              | 403    | The account has not verified its email address yet, so it cannot post, comment or look up addresses.                  |
| `site.disabled`                      | 403    | An admin has paused this with a [kill switch](/administering/kill-switches/), such as posting.                        |
| `age.declaration_required`           | 403    | Content flagged sensitive or NSFL takes this only from an account that declared it is 16 or older.                    |
| `community.banned`                   | 403    | The account is banned from the community.                                                                             |
| `community.posting_restricted`       | 403    | Only the community's moderators and owners, and site admins, may post in it.                                          |
| `post.author_required`               | 403    | Only the post's author may edit, delete or restore it.                                                                |
| `comment.author_required`            | 403    | Only the comment's author may edit or delete it.                                                                      |
| `post.locked`                        | 403    | The post is locked and takes no new comments.                                                                         |
| `notification.not_yours`             | 403    | The notification belongs to another account.                                                                          |
| `mod.moderator_required`             | 403    | The action needs a moderator or the owner of the community.                                                           |
| `community.owner_required`           | 403    | Adding or removing a moderator needs an owner of the community.                                                       |
| `community.owner_change_unavailable` | 403    | Making, changing or removing an owner is not available here; moderators can be changed.                               |
| `community.not_local`                | 403    | The community belongs to another instance, so this is done there.                                                     |
| `target.protected`                   | 403    | The action may not target this account: yourself, the instance or a site admin. Blocking one of these is refused too. |
| `report.admin_only`                  | 403    | These reports are for the site admins and cannot be sent to the community's moderators.                               |
| `target.not_found`                   | 404    | The thing does not exist here, or the account may not see it.                                                         |
| `target.deleted`                     | 404    | The thing has been deleted.                                                                                           |
| `community.deleted`                  | 404    | The community has been deleted.                                                                                       |
| `community.removed`                  | 404    | A site admin has removed the community.                                                                               |
| `reason.required`                    | 422    | A removal or a ban needs a reason.                                                                                    |

### What the request asks for

Each of these answers `422`: the request has the right shape, but the operation cannot do what it asks.

| Code                         | Meaning                                                                                                                                        |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `post.kind_fixed`            | An edit cannot change a post's kind: a text post takes no link, and a link post keeps its link and takes no body.                              |
| `comment.depth_exceeded`     | The comment replied to is at the deepest level a thread has, 50 levels, so it takes no reply.                                                  |
| `report.self`                | An account cannot report its own post, comment or account.                                                                                     |
| `report.category_invalid`    | The category does not fit what is reported.                                                                                                    |
| `report.reason_required`     | The category `other` needs `details`, or a note on reports or a removal's explanation contains U+0000.                                         |
| `report.forward_unavailable` | The report cannot be sent to another server: its category stays here, or there is no one there to send it to.                                  |
| `block.own_instance`         | This server's own host cannot be blocked.                                                                                                      |
| `profile.invalid`            | A profile field is too long once trimmed, or contains U+0000.                                                                                  |
| `community.invalid`          | A community field is outside its limits, or contains U+0000.                                                                                   |
| `page.invalid`               | A page's title or body is one the site does not take, such as text containing U+0000.                                                          |
| `page.unresolved_tokens`     | The page still holds a placeholder, or a site detail it needs is empty, so it cannot be published.                                             |
| `settings.invalid`           | A setting's value does not meet that setting's rules, such as text containing U+0000 or a `modlog.trusted_instances` entry that is not a host. |
| `report.not_content`         | Removing reported content needs a post or comment; reports about a person or community are resolved instead.                                   |
| `media.hold_invalid`         | The hold cannot be placed as sent, for example its date is not in the future.                                                                  |
| `peer.invalid_domain`        | The server named is not a valid host name.                                                                                                     |
| `peer.local_instance`        | The server named is this one, which is not a peer.                                                                                             |

### The state of the thing

Each of these answers `409`: the thing is already in the state the request asks for, or not in the state it needs.

| Code                       | Meaning                                                                |
| -------------------------- | ---------------------------------------------------------------------- |
| `target.removed`           | A moderator has removed the thing.                                     |
| `target.not_removed`       | The thing is not removed, so there is nothing to restore.              |
| `target.locked`            | The post is already locked.                                            |
| `target.not_locked`        | The post is not locked.                                                |
| `target.pinned`            | The post is already featured in its community.                         |
| `target.not_pinned`        | The post is not featured in its community.                             |
| `post.not_deleted`         | The post is not deleted, so there is nothing to restore.               |
| `report.duplicate`         | The account already has an open report about this.                     |
| `pin.not_followed`         | Only a community the account follows, or asked to join, can be pinned. |
| `block.limit`              | The block list is full: 500 people, 500 communities or 200 instances.  |
| `target.banned`            | The person is already banned from the community.                       |
| `target.not_banned`        | The person is not banned from the community.                           |
| `target.site_banned`       | The person is already banned from the site.                            |
| `target.not_site_banned`   | The person is not banned from the site.                                |
| `community.role_unchanged` | The person already holds this role in the community.                   |
| `report.not_open`          | No open report matches: it was resolved, dismissed or moved.           |
| `media.not_quarantined`    | The image is not quarantined.                                          |
| `media.already_decided`    | An admin already confirmed or released this image.                     |
| `media.hash_exists`        | The hash is already on the blocklist.                                  |
| `page.not_published`       | The page has no published version to take off the site.                |

A code that is not tied to a status answers `422`: the operation understood the request but cannot act on it.

### Looking up addresses

`POST /resolve` can answer these besides the codes above. See [Looking up an address on another server](/api/posting-and-your-account/#looking-up-an-address-on-another-server).

| Code                    | Status | Meaning                                                                                                                                                                     |
| ----------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `form.invalid`          | 422    | `q` is not a handle or an `https` link this server looks up.                                                                                                                |
| `instance.blocked`      | 403    | The address, or what it names, is on a server this one or the account blocks.                                                                                               |
| `content.nsfw_rejected` | 403    | The post is in a community flagged sensitive or NSFL, which this server does not fetch. An account that has not declared it is 16 or older gets `target.not_found` instead. |
| `target.not_found`      | 404    | Nothing was found, or the account may not see what was.                                                                                                                     |
| `target.gone`           | 404    | The other server says the thing was deleted.                                                                                                                                |
| `target.removed`        | 409    | A moderator has removed what the address names.                                                                                                                             |
| `resolve.paused`        | 503    | An admin has paused the inbox, so this server looks nothing up on others.                                                                                                   |
| `peer.unreachable`      | 503    | The other server did not answer in time or could not be reached.                                                                                                            |
| `peer.invalid`          | 422    | The other server answered with something that is not a valid object.                                                                                                        |
| `object.unvouched`      | 422    | The thing lives on another server than its community, so neither vouches for it.                                                                                            |
| `object.unsupported`    | 422    | The address names a kind of thing this server does not show.                                                                                                                |
| `resolve.too_large`     | 422    | The lookup needed more fetches or bytes than one lookup may use.                                                                                                            |
| `resolve.failed`        | 422    | The lookup failed for a reason the server does not name.                                                                                                                    |

## Handling errors

- Branch on `code`, not on `detail` or `title`.
- Retry `429` and `503` after `Retry-After`. Retry a `500` at most once or twice, later. A `503` from a lookup (`resolve.paused`, `peer.unreachable`) carries no `Retry-After`: try it again later.
- Do not retry other `4xx` answers unchanged. Fix the request, the token or its scopes first. A `409` usually means the change is already made.
- On `401`, stop and ask for a new token: retrying with the same one will not help.
