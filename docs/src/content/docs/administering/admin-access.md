---
title: Admin access and two-factor
description: What makes an account a site admin, why the admin pages need two-factor, and what each admin tab is for.
sidebar:
  order: 1
---

A site admin runs the instance day to day from the admin pages under `/admin`. This page explains who counts as an admin and how to get in.

## Who is an admin

The first admin account is created on the server, from the command line, when the instance is set up. See [First admin](/self-hosting/first-admin/).

Being an admin takes three things at once:

1. Your account has the admin role.
2. Two-factor authentication is turned on for your account.
3. The session you are using passed two-factor: you signed in with a code, or you turned two-factor on in this session.

If any of these is missing, your account works like any other member's. The admin pages refuse you, and actions that need an admin are refused too.

:::note
This arrives in the next release of feddit-core.
:::

Most admin actions can also be automated through the API, with a token that has `admin:` scopes. You can create such a token only in a session that passed two-factor, and only by typing a current code from your authenticator app when you create it. It acts as an admin only while all three hold, and turning two-factor off revokes it. See [Moderation and admin](/api/moderation-and-admin/).

## Turn on two-factor

1. Sign in with your admin account.
2. Open **Security settings** (`/settings/security`).
3. Set up an authenticator app and confirm it with a code.

When you confirm the code, every other session of your account is signed out. The session you confirmed in counts as having passed two-factor, so you can open the admin pages right away.

From then on, sign in with your password and a code each time. From the next release, an emailed code or Google is followed by the two-factor code in the same way. A session that skipped the code never has admin access.

## What the admin pages say when they refuse you

| You see                                                  | Why                                                                                                     | What to do                                |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| "Only site admins can use this page."                    | Your account is not an admin.                                                                           | Nothing: this page is for admins.         |
| "Turn on two-factor authentication to use this page."    | Your account has no two-factor.                                                                         | Follow the **Security settings** link.    |
| "Sign in again with a two-factor code to use this page." | Two-factor is on, but this session was signed in without a code (for example, before you turned it on). | Sign out, then sign in again with a code. |

Some tabs word the first two messages for their own area, such as "Only site admins can manage bans."

## The admin tabs

| Tab                            | What you do there                                                                                                    | Page                                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **Settings**                   | Site name, operator details, account cap, federation settings, banner, width (until the next release), kill switches | [Site settings](/administering/site-settings/), [Kill switches](/administering/kill-switches/) |
| **Pages**                      | Write and publish the terms, privacy policy, rules, About and other site pages                                       | [Pages and operator details](/administering/legal-pages/)                                      |
| **Reports**                    | Handle reports from every community and those sent only to admins                                                    | [Reports, bans and peers](/administering/reports-bans-peers/#reports)                          |
| **Bans**                       | Ban people from the whole instance, and lift bans                                                                    | [Reports, bans and peers](/administering/reports-bans-peers/#site-bans)                        |
| **Peers**                      | Hide media from, pause or block other instances                                                                      | [Reports, bans and peers](/administering/reports-bans-peers/#peers)                            |
| **Media**                      | Review uploaded images that a scan held back                                                                         | [Media scanning](/administering/media-scanning/)                                               |
| **Registration and invites**   | Create and revoke invites, and see how many accounts are used                                                        | [Registration and invites](/administering/registration-and-invites/)                           |
| **Sign-in** (next release)     | See how members sign in, and set up Google sign-in                                                                   | [Sign-in and Google](/administering/sign-in/)                                                  |
| **Custom code** (next release) | Add your own HTML to the head and end of every page, and your own CSS                                                | [Custom code](/administering/custom-code/)                                                     |

The **Reports** tab is also open to community moderators, for the communities they moderate. Every other tab is for admins only.

Most changes you make on these tabs are written to the modlog: settings, publishing and unpublishing pages, bans, peer controls, media decisions and blocked hashes, and removals from the report queue. Saving a page draft, creating or revoking an invite, and resolving, dismissing or escalating a report are not. From the next release, saving custom code is written there too. See [The modlog for admins](/administering/modlog/).

## Pin posts to Home

:::note
This arrives in the next release of feddit-core.
:::

Pinning a post to Home is not on an admin tab: as an admin, you find **Pin to Home** among the moderation tools on the post's own page. See [Pin a post](/moderating/community-tools/#pin-a-post).
