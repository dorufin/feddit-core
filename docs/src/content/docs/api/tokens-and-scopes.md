---
title: Tokens and scopes
description: How to create an access token, what each scope allows and what ends a token.
sidebar:
  order: 2
---

:::note
This arrives in the next release of feddit-core.
:::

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

Tokens are created on the website, never through the API. You need a local account with a verified email address that is not banned from the site, and the API must be turned on. See [Profile, settings, two-factor and blocks](/using/profile-and-settings/).

## The API tokens tab

Open the account menu, choose **Settings**, then the **API tokens** tab. The tab shows while the API is turned on, and whenever your account has tokens listed, so you can always find and revoke them. While the API is off, the tab says "The API is not turned on for this site, so tokens cannot be made or used." and offers no new token.

Each token is a card with its name, badges, what it can do and its scopes, and three dates: **Created**, **Last used** (**Never used** until its first request) and **Expires** (**Expired** once it has passed, or **Revoked** with the day it was revoked). **Last used** is updated at most once every 10 minutes. A token that expires within 14 days shows how many days it has left.

The badges are **Admin** for a token with an `admin:` scope, **Moderation** for one with a `mod:` scope, **New** for the one you just made, and **Revoked** or **Expired** for a token that no longer works.

Revoked and expired tokens stay listed for 30 days, after the live ones, so you can see them end. They have no **Revoke** button and do not count toward the limit.

## Create a token

1. On the **API tokens** tab, press **New token**.
2. Enter a **Name**, up to 80 characters, so you can tell your tokens apart, for example the app it is for.
3. Under **What it can do**, pick a preset:
   - **Read only**: `read`.
   - **Moderation bot**: `read`, `mod:read` and `mod:write`. Offered to moderators and site admins.
   - **Admin tool**: `read`, `admin:read`, `admin:reports` and `admin:bans`. Shown to site admins, and can be chosen only in a session signed in with two-factor.
4. To pick single scopes instead, open **Choose exactly**. It starts from the preset and lists every scope you may choose, in the groups **Reading**, **Your account**, **Posting**, **Moderation** and **Site admin**. No preset includes the account and posting scopes: choose them here.
5. Under **Expires**, choose **in 30 days**, **in 60 days**, **in 90 days** (the default) or **in 1 year**. A token with moderation or admin powers lasts at most 90 days.
6. If the token has any admin scope, enter the current 6 digit code from your authenticator app under **Two-factor code**. See [The two-factor code](#the-two-factor-code).
7. Press **Create token**.
8. Under **Copy your new token**, press **Copy** and put the token where the app can read it. It will not be shown again. Press **Done**.

### Limits on creating

- An account may hold 20 live tokens: not revoked and not expired. At 20, the tab says "You have 20 tokens, the most an account can have. Revoke one to make another." instead of offering **New token**.
- Each press of **Create token** spends one of 10 token creations an account has per hour, whether it succeeds or not. Past that, the form says "You have made many tokens in the last hour. Wait a while and try again."
- A token with any `mod:` or `admin:` scope cannot be made to last longer than 90 days. The longest lifetime for any token is 1 year.

## Scopes

Each operation needs exactly one scope, named on its page in the [API reference](/api/reference/) and in the OpenAPI document. No scope includes another: a token with `mod:read` and no `read` cannot use the `read` operations. `GET /api/v1/token` works with any valid token, and `GET /api/v1/site` and `GET /api/v1/openapi.json` need no token.

What each scope allows, in the groups the form lists them in:

| Group        | Scope                | Allows                                                                                                                      |
| ------------ | -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Reading      | `read`               | Read posts, comments, communities and profiles as you see them, and look them up on other servers.                          |
| Your account | `account:read`       | See your inbox, saved posts, follows and blocks.                                                                            |
| Your account | `account:write`      | Change your profile, follows, saved posts and blocks.                                                                       |
| Posting      | `posts:write`        | Write and edit posts.                                                                                                       |
| Posting      | `comments:write`     | Write and edit comments.                                                                                                    |
| Posting      | `votes:write`        | Vote.                                                                                                                       |
| Posting      | `reports:write`      | Report posts, comments, people and communities.                                                                             |
| Posting      | `communities:write`  | Edit communities you own or moderate.                                                                                       |
| Moderation   | `mod:read`           | See reports and removed content in communities you moderate.                                                                |
| Moderation   | `mod:write`          | Act on reports, remove, restore and lock content, pin posts, ban, and add or remove moderators in communities you moderate. |
| Site admin   | `admin:read`         | See the admin pages.                                                                                                        |
| Site admin   | `admin:reports`      | Act on reports across the site.                                                                                             |
| Site admin   | `admin:bans`         | Ban and unban people from the site.                                                                                         |
| Site admin   | `admin:peers`        | Choose which instances this site connects with.                                                                             |
| Site admin   | `admin:registration` | Manage sign-ups and invites.                                                                                                |
| Site admin   | `admin:settings`     | Change the site settings.                                                                                                   |
| Site admin   | `admin:pages`        | Edit the site pages.                                                                                                        |
| Site admin   | `admin:media`        | Manage uploaded images.                                                                                                     |
| Site admin   | `admin:pins`         | Pin posts to Home.                                                                                                          |

The **Moderation** group shows to moderators and site admins, and **Site admin** to site admins.

A token can be given only scopes that some operation needs. `media:write`, for uploading images, is defined but not offered: the API has no uploads yet, so the form does not list it and a token cannot have it.

A request whose token lacks the operation's scope is refused with `403` and `api.scope_missing`. A token with the scope is still refused when the account may not do the thing, with the code the website would give, such as `mod.moderator_required`.

### Reading

`read` always answers what an ordinary member sees, even when the token's owner moderates the community or is a site admin: a removed post comes without its content, and removed comments without their authors or text. To read removed content in a community you moderate, use the `mod:read` operations. See [Moderation and admin](/api/moderation-and-admin/).

### Moderator scopes

`mod:read` and `mod:write` work in the communities the owner moderates, as on the website. They need no two-factor. On these operations a site admin acts as a member too: admin power applies only on operations that need an `admin:` scope.

### Admin scopes

The `admin:` scopes are for site admins, and are guarded more closely:

- Only a site admin with two-factor turned on can choose them, and only in a session signed in with a two-factor code. A session that did not pass two-factor is refused with `token.scope_ineligible`: sign in again with your code. See [Two-factor sign-in](/using/profile-and-settings/#two-factor-sign-in).
- Creating the token also needs a current code from your authenticator app, given at that moment. See [The two-factor code](#the-two-factor-code).
- A token with an `admin:` scope lasts at most 90 days.
- A token acts as an admin only while its owner is a site admin with two-factor on, and only if it was created under the two-factor the account has now: a token made before two-factor was turned off and on again never acts as an admin. Otherwise its `admin:` operations are refused with `403` and `auth.admin_required`. This is checked on every request.
- Admin power applies only on operations that need an `admin:` scope. On every other operation the token acts as an ordinary member.

`GET /api/v1/token` reports `owner.siteRole` as `admin` when its owner is a site admin and the token meets the rule above, whatever its scopes, and `user` otherwise. Only its `admin:` scopes, if it has any, use that role.

### The two-factor code

When the scopes you chose include any admin scope, the form shows a **Two-factor code** field just before **Create token**, with the hint "Admin powers need the current 6 digit code from your authenticator app, each time you make a token." A session signed in with two-factor is not enough on its own: every admin token needs a code of its own.

- Only a code from your authenticator app is taken. Recovery codes are not.
- A code works once. A code you used to sign in cannot also make a token, and a code that made a token cannot be used again. A code is used up only when the token is made, so a refusal for another reason does not spend it.
- A missing, wrong or already used code is refused with "Admin powers need the newest code from your authenticator app. Enter it and try again.", and the field is emptied for the next code.
- A wrong or used code here never counts toward the two-factor sign-in lockout, and never clears it. What bounds tries is the allowance for creating tokens: every press of **Create token** spends one of the account's 10 an hour before the code is checked. See [Limits on creating](#limits-on-creating).
- While your second factor is locked after too many wrong codes at sign-in, the form refuses admin tokens for as long as the lock lasts, with "Too many wrong codes. Wait a few minutes and try again."

Tokens without an admin scope need no code.

## What ends a token

| What happens                                   | Which tokens                                                     | Answer from then on        |
| ---------------------------------------------- | ---------------------------------------------------------------- | -------------------------- |
| You revoke it                                  | That token                                                       | `401` `auth.token_invalid` |
| It reaches its expiry                          | That token                                                       | `401` `auth.token_expired` |
| You change your password, or reset it by email | Every token of the account                                       | `401` `auth.token_invalid` |
| You turn two-factor off                        | Every token created in a session signed in with two-factor       | `401` `auth.token_invalid` |
| You are banned from the site                   | Every token of the account, refused for as long as the ban lasts | `401` `auth.site_banned`   |
| Your account is deleted                        | Every token of the account                                       | `401` `auth.actor_deleted` |

Tokens made in a session signed in with two-factor are the only ones that can act as an admin, so turning two-factor off ends every token with admin power.

While an admin has the API turned off, every request is refused with `api.disabled`. Tokens are kept, and work again when the API is turned back on.

## Revoke a token

1. Open **Settings**, then the **API tokens** tab.
2. Press **Revoke** on the token's card.
3. Press **Revoke token** to confirm.

Anything using the token stops working at once: every request checks it. Revoking cannot be undone. It works while the API is turned off too.

## If a token leaks

1. Note its **Last used** date to see whether it was used after the leak. It can lag by up to 10 minutes.
2. Revoke it at once, as above. It stops working on the next request.
3. Create a new token with only the scopes the app needs, and the shortest expiry that works for it.

## What the API cannot do

These stay on the website, where they need your password, a two-factor code or a signed-in browser:

- your password and two-factor sign-in;
- your sessions;
- deleting your account;
- creating, listing and revoking API tokens.

The API also does not upload images, show or change your email address, declare your age, create communities or change their owners. See [Posting and your account](/api/posting-and-your-account/#what-is-not-in-the-api).
