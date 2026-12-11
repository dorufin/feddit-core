---
title: Tokens and scopes
description: How to create an access token and what each scope allows.
sidebar:
  order: 2
---

## What a token is

A token is a secret that lets a script, bot or tool use the API as you. It acts as its owner and never with more than the owner may do: on every request feddit-core checks the owner's role, bans and what they may see, exactly as on the website. A token's scopes only narrow that further.

Anyone who has the token can do what its scopes allow until it expires or is revoked. Keep it as secret as a password.

## The format

A token looks like this (an invented example):

```text
pblp_q3HvR8tLm2XwZ5bN7cK1yP4dF9gJ6sA0eU2iO8rT5wY_k4Rz7Q
```

It is `pblp_`, 43 letters and digits, `_`, and 6 more letters and digits. The last six are a checksum of the rest. A token with the wrong shape or checksum is refused without being looked up, and the fixed prefix and checksum let secret scanners recognise a leaked token.

The server keeps only a keyed hash of the token. It shows the token once, when it is created, and cannot show it again.

## Who can create one

Tokens are created on the website, never through the API. You need a local account with a verified email address that is not banned from the site. See [Profile, settings, two-factor and blocks](/using/profile-and-settings/).

## Create a token

1. Open the account menu, choose **Settings**, then the **API tokens** tab.
2. Press **New token**.
3. Enter a **Name**, up to 80 characters, so you can tell your tokens apart, for example the app it is for.
4. Under **What it can do**, pick a preset: **Read only**, **Moderation bot** or **Admin tool**. Open **Choose exactly** to tick or untick single scopes.
5. Under **Expires**, choose **in 30 days**, **in 60 days**, **in 90 days** or **in 1 year**.
6. Press **Create token**.
7. Under **Copy your new token**, press **Copy** and put the token where the app can read it. It will not be shown again. Press **Done**.

The **API tokens** tab lists your tokens with their scopes, when each was created, when it was last used and when it expires. **Last used** is updated at most once every 10 minutes.

### Expiry and the limit

- Every token expires. The longest lifetime is 365 days, and 90 days for a token with any `mod:` or `admin:` scope.
- An expired token is refused with `auth.token_expired`. It stays in your list until you revoke it.
- An account may hold 20 live tokens: not revoked and not expired. Creating another is refused with `token.limit`.

## Scopes

Each operation needs exactly one scope, named in the [API reference](/api/reference/) and the OpenAPI document. No scope includes another: a token with `posts:write` and no `read` cannot read. `GET /api/v1/token` works with any valid token.

| Scope                | Allows                                                          |
| -------------------- | --------------------------------------------------------------- |
| `read`               | Read posts, comments, communities and profiles as you see them. |
| `account:read`       | See your inbox, saved posts, follows and blocks.                |
| `account:write`      | Change your profile, follows, saved posts and blocks.           |
| `posts:write`        | Write and edit posts.                                           |
| `comments:write`     | Write and edit comments.                                        |
| `votes:write`        | Vote.                                                           |
| `reports:write`      | Report posts and comments.                                      |
| `media:write`        | Upload images.                                                  |
| `communities:write`  | Edit communities you own or moderate.                           |
| `mod:read`           | See reports and removed content in communities you moderate.    |
| `mod:write`          | Remove, restore, lock and ban in communities you moderate.      |
| `admin:read`         | See the admin pages.                                            |
| `admin:reports`      | Act on reports across the site.                                 |
| `admin:bans`         | Ban and unban people from the site.                             |
| `admin:peers`        | Choose which instances the site connects with.                  |
| `admin:registration` | Manage sign-ups and invites.                                    |
| `admin:settings`     | Change the site settings.                                       |
| `admin:pages`        | Edit the site pages.                                            |
| `admin:media`        | Manage uploaded images.                                         |

A request whose token lacks the operation's scope is refused with `403` and `api.scope_missing`. A token with the scope is still refused when the account may not do the thing, with the same code the website would give, such as `mod.moderator_required`.

### Moderator scopes

`mod:read` and `mod:write` work in the communities the owner moderates, as on the website. They need no two-factor.

### Admin scopes

The `admin:` scopes are for site admins, and are guarded more closely:

- Only a site admin with two-factor turned on can choose them, and only while signed in with a two-factor code. A session that did not pass two-factor, for example one signed in before two-factor was turned on, is refused with `token.scope_ineligible`: sign in again with your code. See [Two-factor sign-in](/using/profile-and-settings/#two-factor-sign-in).
- A token with an `admin:` scope lasts at most 90 days.
- Admin power is checked on every request. If the owner turns two-factor off or stops being a site admin, the token's admin power ends at once: its `admin:` operations are refused.
- Admin power applies only on operations that need an `admin:` scope. On every other operation the token acts as an ordinary member, even when its owner is an admin.

`GET /api/v1/token` reports `owner.siteRole` as `admin` when the token carries admin power, and `user` otherwise.

## Revoke a token

1. Open **Settings**, then the **API tokens** tab.
2. Press **Revoke** beside the token.
3. Press **Revoke token** to confirm.

Anything using the token stops working at once: every request checks it. Revoking cannot be undone.

A token also stops working when it expires, when its owner's account is deleted (`auth.actor_deleted`) or when its owner is banned from the site (`auth.site_banned`). While an admin has the API turned off, every request is refused with `api.disabled`, and the token works again when the API is turned back on.

## If a token leaks

1. Note its **Last used** date, which the revoke dialog also shows, to see whether it was used after the leak. It can lag by up to 10 minutes.
2. Revoke it at once, as above. It stops working on the next request.
3. Create a new token with only the scopes the app needs, and the shortest expiry that works for it.

## What the API cannot do

These stay on the website, where they need your password, a two-factor code or a signed-in browser:

- your password and two-factor sign-in;
- your sessions;
- deleting your account;
- creating, listing and revoking API tokens.
