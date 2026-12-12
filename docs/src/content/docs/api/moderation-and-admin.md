---
title: Moderation and admin
description: How the moderation and admin operations are organised, which scope each group needs and when a reason is required.
sidebar:
  order: 8
---

:::note
This arrives in the next release of feddit-core.
:::

Besides reading, the API lets moderators and site admins do through a script what they do on the website. The operations follow the same rules as the website's tools and write the same modlog entries. This page explains how they are organised; the [API reference](/api/reference/) has each operation.

## Moderation, under `/mod`

Moderation operations sit under `/api/v1/mod`. They work in the communities the token's owner moderates, as on the website. Elsewhere they refuse with `mod.moderator_required`, or, for reads, answer what a member sees.

- **`mod:read`** covers what a moderator looks at: the report queue of the communities you moderate, one reported post, comment or person with its reports, a community's bans, and the modlog of your communities. It also reads posts and comment threads with removed content shown, where you moderate the community.
- **`mod:write`** covers what a moderator does: remove and restore posts and comments, lock and unlock posts, feature and unfeature them, ban and unban people from a community, add and remove moderators, and resolve, dismiss, escalate or act on reports.

A few actions have narrower rules:

- Locking and featuring work only in communities this site hosts. For a community on another server, the request is refused with `community.not_local`.
- Adding and removing moderators works only in communities this site hosts, and only for the community's owners. Owners cannot be made, changed or removed through the API: the request is refused with `community.owner_change_unavailable`.
- There is no way to create a community through the API. Editing a community's settings is a member operation, with `communities:write`: see [Posting and your account](/api/posting-and-your-account/#communities-you-run).

On moderation operations a site admin acts as a member: admin power applies only on the `/admin` operations. A site admin's token moderates only the communities the admin moderates.

## Administration, under `/admin`

Admin operations sit under `/api/v1/admin` and answer only while the token's owner is a site admin who can act as one now. Otherwise they refuse with `403` and `auth.admin_required`. See [Admin scopes](/api/tokens-and-scopes/#admin-scopes).

Every read under `/admin` needs `admin:read`. Each kind of change has its own scope:

| Scope                | Changes                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `admin:reports`      | Remove reported content, resolve or dismiss reports, and move reports between the admins and a community's moderators. |
| `admin:bans`         | Ban people from the site and lift bans.                                                                                |
| `admin:peers`        | Act on another server: its media, its inbox, blocking or unblocking it.                                                |
| `admin:registration` | Create and revoke invites.                                                                                             |
| `admin:settings`     | Change site settings, the [kill switches](/administering/kill-switches/) included.                                     |
| `admin:pages`        | Save, publish and unpublish the site's pages.                                                                          |
| `admin:media`        | Block and unblock image hashes, and confirm, release or hold quarantined images.                                       |
| `admin:pins`         | Pin posts to the top of Home and Local, and take the pins off.                                                         |

An invite's code is in the answer that creates it and is never shown again, as on the website.

## Pinned posts

Posts are pinned in two places, as on the website (see [Pin a post](/moderating/community-tools/#pin-a-post)):

- In a community: `POST /api/v1/mod/posts/{id}/feature` and `/unfeature`, with `mod:write`, by the moderators of a community this site hosts. The pin is sent to the servers that follow the community. A post shows it as `featured`.
- On Home: `POST /api/v1/admin/posts/{id}/feature` and `/unfeature`, with `admin:pins`, by site admins. The pin stays on this server and leads Home, and Local when the post's community is on this server. A post shows it as `featuredLocal`.

The first page of a feed (`all` and `local`) or of a community's posts starts with up to 5 pinned posts, beyond `limit`. Later pages leave them out. See [Pagination](/api/pagination/#pinned-posts-on-the-first-page).

## Reasons

Actions that take something away need a reason, as on the website:

- Removing a post or comment, and banning someone from a community or from the site, need a `reason`. An empty one is refused with `form.invalid`. One of only spaces is refused with `reason.required` for a removal or a community ban, and with `form.invalid` for a site ban.
- Removing reported content needs the community `rule` it broke and an `explanation`. Together they become the statement of reasons.
- Releasing a quarantined image needs a `note` saying why.
- Holding a quarantined image needs the authority, its reference and a date.

Most other actions take an optional `reason` or `note`, such as restoring, locking, lifting a ban or resolving reports.

Text sent to these operations may not contain the character U+0000, and a request with one changes nothing. In a reason, an image's note, a hold's reference or an invite's label, it is refused with `422` and `form.invalid`, naming the field. In a note on reports or a removal's explanation, it is refused with `422` and `report.reason_required`. In a page's title or body it is `page.invalid`, and in a setting's value `settings.invalid`, both `422`. See [Validation errors](/api/errors/#validation-errors).

Most moderation actions take an optional `public`. They are shown in the public modlog unless the request sends `"public": false`, which keeps them to staff and the person concerned. A site ban's reason, and the reason for lifting one, is shown publicly only when the request sends `"public": true`.

## Answers

A moderation action answers with the id of the modlog entry it wrote. Report actions answer with how many reports they closed or moved. A request for a change already made, such as locking a locked post, answers `409`. See [Errors](/api/errors/#the-state-of-the-thing).
