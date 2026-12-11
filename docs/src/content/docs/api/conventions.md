---
title: Conventions
description: Ids, handles, timestamps, request bodies, CORS, caching and versions across the API.
sidebar:
  order: 5
---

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

Operations that return lists take `cursor` and `limit` and answer a page with `items` and `nextCursor`. See [Pagination](/api/pagination/).

## Query parameters

- Query values arrive as text. Where an operation takes a number, send digits (`limit=10`); where it takes a yes-or-no value, send `true` or `false`.
- If a key is repeated, only its first value is used.
- A key the operation does not take is refused with `422`. An operation that takes no query refuses any query.

## Request bodies

- Only `POST`, `PUT`, `PATCH` and `DELETE` requests carry a body.
- A body must be JSON, sent with `Content-Type: application/json`. Another type answers `415`, and JSON that does not parse answers `400`.
- A body may be at most 256 KiB, whatever `Content-Length` says. A larger one answers `413`.
- An empty body counts as no body.
- A field the operation does not take is refused with `422`, its path in `errors` and the message `must be removed`. Nothing unknown is silently ignored, so a misspelt field is caught.

```sh
curl -X POST https://example.social/api/v1/token \
  -H "Authorization: Bearer $FEDDIT_CORE_TOKEN"
```

This answers `405` with `Allow: GET`: `/api/v1/token` takes only `GET`.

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
