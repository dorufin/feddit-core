---
title: Errors
description: The error format the API returns and what each error code means.
sidebar:
  order: 4
---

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

| Status | When                                                                                                                                           |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `200`  | Success, with a body.                                                                                                                          |
| `201`  | Created: the body is the new resource.                                                                                                         |
| `204`  | Success, with no body.                                                                                                                         |
| `400`  | The body is not valid JSON.                                                                                                                    |
| `401`  | No token, or the token was refused. The answer carries `WWW-Authenticate`.                                                                     |
| `403`  | The token lacks the operation's scope, or the account may not do this.                                                                         |
| `404`  | No such operation or thing, or one the account may not see. Also the answer to every request but a CORS preflight while the API is turned off. |
| `405`  | The path exists but does not take this method. The `Allow` header lists the methods it takes.                                                  |
| `409`  | The thing is already in the state asked for, or the request clashes with what exists, such as a second report of one post.                     |
| `413`  | The body is larger than 256 KiB, or an upload is too large.                                                                                    |
| `415`  | The body is not `application/json`.                                                                                                            |
| `422`  | The input does not match what the operation takes (`form.invalid`), or the operation understood it but cannot act on it.                       |
| `429`  | A request or action budget is spent. Wait for `Retry-After`. See [Rate limits](/api/rate-limits/).                                             |
| `500`  | The operation failed on the server.                                                                                                            |
| `503`  | The API is busy, or a service it needs is not available. Wait for `Retry-After` where the answer has one.                                      |

Something the account may not see answers `404` with `target.not_found`, the same as something that does not exist, so a `404` does not tell whether a hidden thing exists.

### Refused tokens

Every refused token answers `401`, whatever the reason:

- `auth.required`: no `Authorization` header. The answer carries `WWW-Authenticate: Bearer`.
- `auth.token_invalid` or `auth.token_expired`: the answer carries `WWW-Authenticate: Bearer error="invalid_token"`.
- `auth.actor_deleted` or `auth.site_banned`: the token's owner has been deleted, or is banned from the site.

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

- `path` names the part of the request and the field in it, joined by dots: `params.id`, `query.limit`, `body.title`. It is the part alone (`query`, `body`) when the operation takes nothing there.
- `message` says what was expected, such as `must be at most 50` or `must be an integer`. A field the operation does not take reads `must be removed`. Messages are for people and may be reworded.

## Reason codes

The codes a client is most likely to meet. Operations pass on the same codes the website uses, so others can appear; the status is always in the answer.

| Code                         | Status | Meaning                                                                         |
| ---------------------------- | ------ | ------------------------------------------------------------------------------- |
| `api.malformed_json`         | 400    | The body is not valid JSON.                                                     |
| `auth.required`              | 401    | The operation needs a token and none was sent.                                  |
| `auth.token_invalid`         | 401    | The token is malformed, fails its checksum, is unknown or was revoked.          |
| `auth.token_expired`         | 401    | The token has passed its expiry.                                                |
| `auth.actor_deleted`         | 401    | The token's owner has been deleted.                                             |
| `auth.site_banned`           | 401    | The token's owner is banned from this site.                                     |
| `api.scope_missing`          | 403    | The token lacks the scope the operation needs.                                  |
| `auth.admin_required`        | 403    | The operation needs a site admin.                                               |
| `admin.two_factor_required`  | 403    | Admin actions need two-factor turned on.                                        |
| `auth.email_unverified`      | 403    | The account has not verified its email address yet.                             |
| `site.disabled`              | 403    | An admin has switched this feature off.                                         |
| `target.protected`           | 403    | The action may not target this account: yourself, the instance or a site admin. |
| `mod.moderator_required`     | 403    | The action needs a moderator or the owner of the community, or a site admin.    |
| `community.banned`           | 403    | The account is banned from the community.                                       |
| `post.locked`                | 403    | The post is locked and takes no new comments.                                   |
| `api.disabled`               | 404    | An admin has turned the API off.                                                |
| `api.not_found`              | 404    | No operation has this path.                                                     |
| `target.not_found`           | 404    | The thing does not exist here, or the account may not see it.                   |
| `target.deleted`             | 404    | The thing has been deleted.                                                     |
| `api.method_not_allowed`     | 405    | The path does not take this method. See the `Allow` header.                     |
| `report.duplicate`           | 409    | The account already has an open report about this.                              |
| `target.removed`             | 409    | A moderator has removed the thing.                                              |
| `api.body_too_large`         | 413    | The body is larger than 256 KiB.                                                |
| `api.unsupported_media_type` | 415    | The body is not `application/json`.                                             |
| `form.invalid`               | 422    | The input does not match what the operation takes. See `errors`.                |
| `rate.limited`               | 429    | A request or action budget is spent.                                            |
| `community.attempts_limited` | 429    | The account used up the community creations the hour allows.                    |
| `api.internal`               | 500    | The operation failed on the server.                                             |
| `api.busy`                   | 503    | The API is serving as many requests as it may at once.                          |

A code that is not tied to a status answers `422`: the operation understood the request but cannot act on it.

## Handling errors

- Branch on `code`, not on `detail` or `title`.
- Retry `429` and `503` after `Retry-After`. Retry a `500` at most once or twice, later.
- Do not retry other `4xx` answers unchanged. Fix the request, the token or its scopes first.
- On `401`, stop and ask for a new token: retrying with the same one will not help.
