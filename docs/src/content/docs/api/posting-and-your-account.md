---
title: Posting and your account
description: How a member's token posts, comments, votes, reports, edits its own account and communities, and looks up addresses on other servers.
sidebar:
  order: 7
---

:::note
This arrives in the next release of feddit-core.
:::

Besides reading, a member's token can do through a script much of what the member does on the website: post, comment, vote, report, and look after its own account. Each operation follows the same rules as the website's forms, so the account can do no more through the API than it can there. This page explains how these operations behave; the [API reference](/api/reference/) has each one, with its fields.

Each kind of write needs its own scope, chosen when the token is made. See [Tokens and scopes](/api/tokens-and-scopes/#scopes).

## Before you write

Posting, commenting and looking up addresses need an account with a verified email address, as on the website. Without one, the request is refused with `403` and `auth.email_unverified`.

The rest of the website's rules apply too:

- While an admin has paused posting with the **Posting** [kill switch](/administering/kill-switches/), posts and comments are refused with `403` and `site.disabled`.
- A ban from a community refuses writes there with `community.banned`.
- A community whose posting is restricted takes posts only from its moderators and owners, and site admins, and refuses others with `community.posting_restricted`.
- A post or community flagged sensitive or NSFL takes no post, comment, vote or edit from an account that has not declared it is 16 or older. The API cannot make that declaration: it is made on the website.

Every write also spends the account's [write budget](/api/rate-limits/#write-budget), and some spend one of the website's own budgets as well. See [Rate limits](/api/rate-limits/#budgets-shared-with-the-website).

Text containing the character U+0000 in a post, comment, report, profile or community field is refused with `422`, as it is in every other text the API takes. For posts, comments and reports this happens before the post allowance or any budget shared with the website is spent. See [Validation errors](/api/errors/#validation-errors).

## Posts

With `posts:write`, a token writes posts in a community, by its id.

- **Text posts** have a `title` and an optional `body` in Markdown.
- **Link posts** have a `url`, starting with `http://` or `https://`, and an optional `title`. They take no `body`.

Image posts cannot be made through the API, since it has no way to upload a file. Mark a post sensitive with `"sensitive": true`; in a community flagged sensitive, every post is marked.

An account can create at most 30 posts per hour through the API, text and link posts together. Past that, the answer is `429` with `rate.limited`. Posts made on the website do not count. See [Creating posts](/api/rate-limits/#creating-posts).

Creating a link post, an edit that sends a `url`, and looking up an address may fetch from other servers, so they run in a small pool of their own: at most 2 across the site at once, and 1 per account. A text post, or an edit that sends no `url`, runs with the account's other requests. Past it, the answer is `503` with `api.busy` and `Retry-After: 2`. See [Operations that fetch from other servers](/api/rate-limits/#operations-that-fetch-from-other-servers).

### Link previews

When a link post is created, the server fetches the linked page for its preview, as the website's form does, and stores the page's picture and type with the post. A request never sends them itself. A page that cannot be fetched leaves the post without them. If the post has no `title`, it takes the page's title. If the page has none either, the request is refused with `422` and `body.title` in `errors`.

Fetching the preview spends one of the account's link-preview budget, which the website's form shares. While an admin has paused the **Remote media** kill switch, which stops previews too, the post is made without a preview.

### Editing, deleting and restoring

An edit changes only the fields it sends. It cannot change what kind of post it is: a text post takes no `url`, and a link post keeps its link and takes no `body`. Either is refused with `422` and `post.kind_fixed`. Giving a link post a new address fetches that page's preview, which spends the link-preview budget again; the same address fetches nothing.

Only the author edits, deletes or restores a post; anyone else is refused with `post.author_required`. A deleted post keeps its comments and shows as deleted, and its author can restore it. A post a moderator removed is not restored this way.

A post that was written or edited is answered in the same shape as reading it.

## Comments and replies

With `comments:write`, a token comments on a post, or replies to one of its comments by naming it as `parentId`. A comment's `body` is Markdown, not blank, and at most 10,000 characters. A thread goes 50 levels deep: a comment at the deepest level takes no reply.

The author edits a comment by sending a new `body`, which replaces the old one, and can delete it. A deleted comment's replies stay in place.

A locked post takes no new comments: the request is refused with `403` and `post.locked`.

Every comment, reply, edit and delete spends one of the account's comment budget, which the website's comment form shares.

## Votes

With `votes:write`, a token sets its vote on a post or a comment to `up` or `down`, or takes it back with `none`. The answer holds the vote as it now stands and the new counts. The counts are left out when the account may no longer see the post or comment because it is flagged sensitive or NSFL; such a vote can still be taken back.

## Reports

With `reports:write`, a token reports a post, a comment, a person or a community, with one of the categories the website's report form offers. Which categories fit depends on what is reported; one that does not fit is refused. The category `other` needs `details`.

A report about a post or comment from another server can also be sent to the moderators there with `"forward": true`, where the category allows it.

The answer is the report's case number, as the website shows it after a report. A second report about the same thing, while the first is still open, is refused with `409` and `report.duplicate`. Every report spends one of the account's report budget, which the website's form shares.

## Your account

Operations under `/api/v1/account` act on the token's own account and no other. Reading needs `account:read`, changing needs `account:write`.

### What `GET /account` returns

The account's id and handle, its display name and bio (in Markdown), when it joined, whether its email address is verified, and whether it has declared it is 16 or older.

It never returns the email address, and nothing about how the account signs in.

### Following communities

A token can join and leave communities. Joining a community on this server is accepted at once; joining one on another server stays pending until that server accepts. A ban from the community refuses the join.

The account's communities are listed as its sidebar lists them, and a separate list holds the communities it owns or moderates, with its role in each.

### Saved posts and followed threads

A token can save and unsave posts, and list them as the **Saved** page does. Following a post's thread brings each new comment in it to the account's notifications.

### Blocks

A token can block and unblock people, communities and instances, and list each kind:

- Blocking a person hides their posts and comments from the account. A site admin, the account itself and a deleted person cannot be blocked.
- Blocking a community hides its posts and ends a follow of it.
- Blocking an instance, by its host, hides everything held here from it and ends follows of its communities. This server's own host cannot be blocked.

An account can block up to 500 people, 500 communities and 200 instances. Blocking twice, or unblocking what is not blocked, changes nothing.

### Pins

A token can pin the communities the account follows, or has asked to join, to its sidebar, unpin them, and move a pin one place up or down. The list of pins is in the sidebar's order.

### Notifications

A token reads the account's notifications as its inbox shows them, under the inbox's filters, with the unread counts. It can mark one notification read or unread, and mark all read. Marking all read answers a batch, which undoes exactly that marking when sent back.

### The profile's text

A token edits the profile's display name, up to 100 characters, and its bio, in Markdown up to 2,000 characters. Each is trimmed. A field left out stays as it is, and an empty one or `null` clears it.

## Communities you run

With `communities:write`, an owner or moderator of a community hosted on this server edits it with the fields of the website's community form: its display name, sidebar, flags, posting restriction, search consent, languages and rules. A field left out stays as it is. Its icon and banner are uploads, so they cannot be changed through the API.

Anyone who does not own or moderate the community is refused with `mod.moderator_required`. A site admin edits a community they do not moderate on the website.

An edit that sends no field is refused with `422`. An edit whose fields all match what is stored succeeds and does nothing: no modlog entry is written, and nothing is sent to other servers.

## Looking up an address on another server

`POST /resolve` finds a community, person, post or comment on another server, as the website's lookup page does. Send `q` as a handle (`!community@host`, `@person@host` or `name@host`) or an `https` link. The answer says what it found, with the id to read it by. It needs only the `read` scope and a verified email address.

Something this server already holds is answered without asking the other server. Otherwise the lookup goes out and spends one of the account's lookup budget, which the website shares. While an admin has paused the **Inbox** kill switch, no lookup goes out: the request is refused with `503` and `resolve.paused`. See [Errors](/api/errors/#looking-up-addresses) for what else a lookup can answer.

## What is not in the API

These stay on the website:

- creating a community;
- uploads and images, so no image posts, avatars, icons or banners;
- the account's email address;
- declaring an age;
- passwords and two-factor sign-in;
- sessions, and creating or revoking API tokens;
- deleting the account;
- making, changing or removing a community's owners.
