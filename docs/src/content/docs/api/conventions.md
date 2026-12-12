---
title: Conventions
description: Ids, handles, timestamps, request bodies, CORS, caching and versions across the API.
sidebar:
  order: 5
---

:::note
This arrives in the next release of feddit-core.
:::

What holds for every operation. The [API reference](/api/reference/) gives each operation's own fields.

## Requests

- The base is `https://<your instance>/api/v1`, such as `https://example.social/api/v1`.
- Send the token as `Authorization: Bearer <token>`. The scheme name is not case-sensitive. See [Tokens and scopes](/api/tokens-and-scopes/).
- Answers with a body are JSON. Errors are `application/problem+json`. See [Errors](/api/errors/).
- A success answers `200` with a body, `201` with the created resource, or `204` with no body. The reference names each operation's status.

## Ids

Ids are UUID strings, such as `01938f6e-5a2c-7b4d-9e1f-3c8a6d2b7e40`. Treat them as opaque: compare them, do not parse them.

## Handles

A person or a community is named by its handle, `name@host`, with no leading `@`: `rowan@example.social`, or `orchards@example.social` for a community. A handle on another server has that server's host.

## Timestamps

Times are ISO 8601 strings in UTC, with milliseconds and a `Z`: `2027-03-11T09:30:00.000Z`. Parse them as instants; do not rely on their exact length.

## People and communities

Wherever an answer mentions a person or a community, it uses the same small object, so a client reads them the same way everywhere.

A person:

```json
{
  "id": "01938f6e-5a2c-7b4d-9e1f-3c8a6d2b7e40",
  "handle": "rowan@example.social",
  "displayName": "Rowan",
  "local": true
}
```

`displayName` is left out when the person has none. `local` is `false` for an account on another server.

A community:

```json
{
  "id": "01938f70-1d4e-7a3b-8c2f-5e9b0a4d6c71",
  "handle": "orchards@example.social",
  "title": "Orchards",
  "local": true
}
```

`local` is `false` for a community hosted on another server.

## Lists

Most operations that return lists answer a page with `items` and `nextCursor`, and take `cursor`, and most also `limit`. See [Pagination](/api/pagination/).

## Query parameters

- Query values arrive as text. Where an operation takes a number, send digits (`limit=10`); where it takes a yes-or-no value, send `true` or `false`.
- If a key is repeated, only its first value is used.
- A key the operation does not take is refused with `422`. An operation that takes no query refuses any query.

## Request bodies

- Only `POST`, `PUT`, `PATCH` and `DELETE` requests carry a body. A body sent with `GET` is not read.
- A body must be JSON, sent with `Content-Type: application/json`. Another type answers `415`, and JSON that does not parse answers `400`.
- A body may be at most 256 KiB, whatever `Content-Length` says. A larger one answers `413`.
- A body must arrive in full within 5 seconds of when the server starts reading it. A slower one answers `408` with `api.body_timeout`. While it arrives, the request holds one of its account's two places for [requests at once](/api/rate-limits/#requests-at-once).
- A missing or empty body counts as an empty object, `{}`. An operation whose body fields are all optional needs nothing sent, and an operation that takes no body accepts none or `{}` and refuses anything else.
- A field the operation does not take is refused with `422`, its path in `errors` and the message `must be removed`. Nothing unknown is silently ignored, so a misspelt field is caught.
- Text sent to the API may not contain the character U+0000: a post, comment, report, profile or community field, a moderation or ban reason, a note on reports or images, a page's title or body, a setting's value, a reason for acting on a server or blocking an image, a hold's reference and an invite's label. A field with one is refused with `422`. See [Validation errors](/api/errors/#validation-errors).
- An answer sent before the whole body has been read closes the connection. See [Errors](/api/errors/#answers-before-the-body-has-arrived).

## Edits and toggles

- A `PATCH` changes only the fields it sends: a field left out stays as it is. Where an operation takes `null` for a field, `null` clears it.
- A community edit whose fields all match what is stored succeeds and does nothing: no modlog entry, and nothing sent to other servers.
- Following a community, saving a post, following a thread, blocking and pinning are a `PUT` to the thing's path, and undoing them is a `DELETE` to the same path. Doing either twice changes nothing, so a request can be sent again safely.
- Operations under `/api/v1/account` always act on the token's own account: their paths name only the thing acted on.

```sh
curl -X POST https://example.social/api/v1/token \
  -H "Authorization: Bearer $FEDDIT_CORE_TOKEN"
```

This answers `405` with `Allow: GET`: `/api/v1/token` takes only `GET`.

## Flagged content

Most read operations that can return posts, comments, communities or people take an optional `nsfw` query parameter; the reference lists it on each one that does. It is the API's form of the website's **Hide NSFW** choice (see [NSFW communities and posts](/using/feeds-and-communities/#nsfw-communities-and-posts)):

- Left out or `false`, content flagged sensitive or NSFL is hidden: lists leave it out, and asking for it by id answers `404` with `target.not_found`.
- `true` asks for flagged content too, but only for an account that has declared it is 16 or older, as on the website. For an account without that declaration, `true` changes nothing.

Use the same `nsfw` value when you follow an id from a list, so every id a list returns can be fetched. The reference says on each operation what `nsfw` covers there.

## CORS and cookies

Any website may call the API from a browser:

- Every answer carries `Access-Control-Allow-Origin: *`. A preflight allows the methods `GET`, `POST`, `PUT`, `PATCH` and `DELETE` and the headers `Authorization` and `Content-Type`, and may be cached for a day.
- Scripts can read the headers `RateLimit`, `RateLimit-Policy`, `Retry-After` and `WWW-Authenticate`.
- The API never reads cookies and allows no credentials. A request from a browser where someone is signed in to the website is treated as having no token, so a web page cannot act as a visitor by sending their cookies.

A token in a browser can be read by any script on that page. Put tokens in browser code only when the page is the token owner's own tool.

## Caching

Every answer carries `Cache-Control: private, no-store`, so neither the browser nor any cache in between stores it, and `X-Content-Type-Options: nosniff`. Keep what you need on your side, such as the site summary or the OpenAPI document.

## Versions

The `v1` in the path is the API's version. The `info.version` of the [OpenAPI document](/api/getting-started/#read-the-openapi-document) is the instance's feddit-core version.

The [Changelog](/api/changelog/) records changes to the API.
