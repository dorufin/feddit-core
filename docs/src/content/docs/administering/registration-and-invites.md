---
title: Registration and invites
description: How invites, the Registration switch and the account cap control who can join.
sidebar:
  order: 4
---

Sign-up on a feddit-core instance is by invite only. Three things decide whether someone can join:

1. an invite code that still works;
2. the **Registration** kill switch being on;
3. the number of accounts being below the **Account cap**.

People who sign up also declare that they are 16 or older.

You manage invites on the **Registration and invites** tab (`/admin/registration`), whose page is titled **Invites**. Only site admins can create and revoke invites.

## Signing up with email or Google

:::note
This arrives in the next release of feddit-core.
:::

People sign up with **Continue with Google** or with an email address and an emailed code. Either only confirms the address. The account is made on **Finish your account**, which asks for the invite code, the username, the date of birth and agreement to the terms. An invite code is always needed. See [Signing up and signing in](/using/signing-in/#sign-up).

How the **Registration** switch affects each way in:

| Path                                            | Registration on                                                           | Registration paused                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| The sign-up page                                | **Continue with Google** (when offered) and an **Email** field            | "Sign-up is paused for now." in place of the form                          |
| An emailed code for an address with no account  | The email offers to create an account, then **Finish your account**       | No email is sent                                                           |
| Google for an address with no account           | **Finish your account**                                                   | "No account here uses your Google address, and sign-up is paused for now." |
| **Finish your account**                         | Makes the account, if the invite works and the account cap is not reached | Refused with "Sign-up is paused for now."                                  |
| Members signing in by email, Google or password | Works                                                                     | Works                                                                      |

The account cap is checked when the account is made, on **Finish your account**: "The beta is full for now. Try again later."

Google appears only once you set it up. See [Sign-in and Google](/administering/sign-in/).

## Check whether sign-up is open

The top of the page shows:

- **Registration**, with the badge **invite only** when the Registration switch is on, or **paused** when it is off;
- the cap, as "Beta cap 12 / 25 accounts";
- a **Registration settings** link to the Settings tab.

To open or close sign-up, use the **Registration** switch under [Kill switches](/administering/kill-switches/). To change the cap, use **Account cap** in [Site settings](/administering/site-settings/#registration).

## The account cap

Sign-up is refused once the number of accounts reaches the cap. The count is local accounts that have a login and have not been deleted, admins included. Deleted accounts free their place.

The default cap is 25. A cap of 0 refuses every sign-up, even with a valid invite.

## Create an invite

1. Fill in the form:
   - **Label**: optional, for your own records ("Who or what is this for").
   - **Referrer**: the person the invite comes from. It starts as you. It must be a person of this instance, such as `@rowan`.
   - **Max uses**: how many people can sign up with it, 1 or more. The default is 1.
   - **Expires**: in 7 days, in 30 days (the default), in 90 days, or never.
2. Press **Create**.

The new invite appears in a notice with its code (such as `PB-7K2Q-XM4D`), how many uses it has, when it expires, and its link, `/invite/<code>` on your site. Press **Copy link** and send it to the person.

:::caution
The code is shown only this once. feddit-core stores only a fingerprint of it and cannot show it again. If you lose it, revoke the invite and create a new one.
:::

A code works in any case and with or without its dashes.

## What the invited person sees

The invite link opens a page that says who invited them (the referrer), the code and how many uses are left, then **Continue to sign up**. If the invite no longer works, the page says why: it has expired, is used up, is no longer valid, or the code is not valid. Each version suggests asking the person who sent it for a new one.

## The invites list

Every invite is listed, newest first, with:

- its label, or "No label";
- its status: **Active**, **Expired**, **Used up** or **Revoked**;
- its referrer;
- its uses, such as "1 / 3 uses";
- when it expires or expired, or "never expires";
- who used it: open "Used by 2 people" to see each handle and the date they joined. An account whose email is not confirmed yet is marked **email unverified**, and a deleted one **deleted**.

Each person who joins stays linked to the invite they used, and through it to its referrer.

## Revoke an invite

Press **Revoke** on the invite's row. It stops working at once, including for someone who is partway through the sign-up form. Its link then shows "This invite is no longer valid".

Revoking an invite does not affect the accounts already created with it. Revoked invites stay in the list.
