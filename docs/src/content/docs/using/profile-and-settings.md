---
title: Profile, settings, two-factor and blocks
description: How to edit your profile, manage how you sign in, change your password, turn on two-factor sign-in, manage sessions and API tokens, block people and delete your account.
sidebar:
  order: 5
---

## Your profile

Open the account menu and choose **Profile**. Your profile shows:

- your display name and handle, such as `@rowan@example.social`;
- when you joined, and how many posts and comments you have;
- the communities you moderate;
- your activity, in three tabs: **Overview**, **Posts** and **Comments**. Sort them by **New** or **Top**.

Badges beside a name: **Admin** for a site admin, **Mod** for a moderator, **Bot** for an automated account, and **You** on your own profile.

### Edit your profile

1. On your profile, press **Edit profile**.
2. Change your **Display name**, up to 100 characters. It is shown above your handle. Leave it empty to show your handle instead.
3. Change your **Bio**, up to 2,000 characters, in [Markdown](/using/posting-and-formatting/#formatting-with-markdown).
4. Press **Save changes**.

Your name and bio are public, and other servers are told when they change. Your handle cannot be changed.

## Settings

Open the account menu and choose **Settings**. It has the tabs **Account**, **Security** and **Blocks**, **API tokens** while the site's API is on or you have tokens, and **Invites** for site admins.

### Account

The Account tab shows your **Username**, your **Email** and whether it is verified, and whether you declared that you are 16 or older.

- If your email is not verified yet, press **Verify it**. On that page, **Send the link again** sends you a new link. It works for 24 hours.
- **Sign out** signs this browser out.
- **Appearance** sets the colours: **System**, **Light** or **Dark**. It is saved in this browser.

## Sign-in methods

:::note
This arrives in the next release of feddit-core.
:::

The **Sign-in methods** section, at the top of the Security tab, lists every way into your account. See [Signing up and signing in](/using/signing-in/).

- **Email**: your address, "a code or a link, whenever you ask". It is **Always on**.
- **Google**: **Linked as** and the Google address, or **Not linked**. It shows when the site offers Google sign-in, or when you have Google linked.
- **Password**: **Set** or **Not set**, with **Change** or **Add**.

### Link or unlink Google

1. Under **Sign-in methods**, press **Continue with Google** on the Google row.
2. Confirm it is you: enter your **Password**, or, without a password, press **Send a code** and enter the **Code from your email**.
3. Press **Continue with Google** and choose your Google account.

Back on the Security tab, the page says "Google linked. You can sign in with it now." A Google account can be linked to one account here only.

To unlink it, press **Unlink**. Your email still signs you in, so unlinking never locks you out.

### Add a password

An account made with Google or an emailed code has no password. In its place, the Security tab shows **Add a password**:

1. Enter a **New password** of at least 12 characters.
2. Press **Send a code**, then enter the **Code from your email**.
3. Press **Add password**.

A password is optional: you can always sign in with your email, or with Google when it is linked.

### Codes from your email

Without a password, the forms that would ask for it ask for a **Code from your email** instead: adding a password, linking Google, turning two-factor on or off, and deleting your account. Press **Send a code** next to the field. The code goes to your account's address and works for 10 minutes, once, in this session, for that one form. **Send again** sends a new code. Five wrong codes end it.

## Password

To change your password:

1. Open **Settings**, then **Security**.
2. Under **Password**, enter your **Current password** and a **New password** of at least 12 characters.
3. Press **Change password**.

Your other sessions are signed out, and every API token you have is revoked. When you have tokens, the form says so: "Changing your password also revokes your API tokens."

If you forgot your password, press **Forgot password** on the sign-in page (next release: on the password page, behind **Use your password**). Enter your email and press **Send the link**. The link works for one hour. Changing your password this way signs out every session and revokes every API token.

## Two-factor sign-in

Two-factor sign-in asks for a code from an authenticator app each time you sign in, as well as your password.

### Turn it on

1. Open **Settings**, then **Security**.
2. Under **Two-factor authentication**, confirm your password and press **Turn on**. Without a password (next release), press **Send a code** and enter the **Code from your email** instead.
3. Scan the QR code with your authenticator app. If you cannot scan it, enter the key shown under it in your app.
4. Enter the 6 digit code from the app and press **Verify and turn on**.
5. Save your **Recovery codes**. **Copy** and **Download .txt** help. They are shown only this once.
6. Tick **I saved these codes somewhere safe.** and press **Done**.

Each recovery code works once. Keep them somewhere other than your phone.

Turning two-factor on signs out your other sessions. This one stays signed in, with two-factor passed.

### Sign in with it

After your password, or (next release) after an emailed code or Google, the site asks for a **Two-factor code**. Enter the 6 digit code from your app and press **Verify**.

If you do not have your app, press **Use a recovery code** and enter one of your saved codes.

### Turn it off

On the Security tab, enter your **Password** and press **Turn off**. Without a password (next release), press **Send a code** and enter the **Code from your email** instead.

Turning two-factor off revokes every API token you created while signed in with a two-factor code.

## Sessions

The **Sessions** list on the Security tab shows each browser or device signed in to your account, with when it was last active and when it signed in. The one you are using is marked **THIS DEVICE**.

- **Revoke** signs one session out.
- **Sign out all other sessions** signs out every session but this one.

## API tokens

:::note
This arrives in the next release of feddit-core.
:::

An API token lets an app or script use the site as you, through the [API](/api/getting-started/). The **API tokens** tab lists your tokens, with what each can do, when it was created, last used and expires, and lets you make a new one or revoke one. It shows while the site's API is on, and whenever you have tokens, so you can always revoke them.

To make a token you need a verified email address. You can have up to 20 live tokens, and make up to 10 an hour, counting every try. A token lasts up to 1 year, or up to 90 days when it has moderation or admin powers.

A token with admin powers can be made only by a site admin signed in with two-factor, and the form asks for a **Two-factor code** each time: the current 6 digit code from your authenticator app, not a recovery code. A code works once, so the code you signed in with will not do; wait for the next one. A wrong code here does not count toward the sign-in lockout, but while wrong sign-in codes have your account locked, this code is refused too. See [The two-factor code](/api/tokens-and-scopes/#the-two-factor-code).

A token ends when you revoke it, when it expires, when you change or reset your password, and, for tokens created while signed in with two-factor, when you turn two-factor off. See [Tokens and scopes](/api/tokens-and-scopes/).

## Blocks

Blocking hides someone or something from you. They are not told.

| You block   | What happens                                                                                             |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| A person    | You stop seeing their posts, comments and replies to you. They can still read your public posts.         |
| A community | Its posts disappear from every feed and you leave it.                                                    |
| An instance | Every person, community and comment from that server disappears for you, and your memberships there end. |

A comment by someone you block keeps its place in a thread, without its text.

### Block from a page

- A person: press **Block** on their profile, or on one of their posts or comments.
- A community: press **Block community** on its page.

### Block by handle

1. Open **Settings**, then **Blocks**.
2. Choose the **People**, **Communities** or **Instances** tab.
3. Enter a handle: `@name@host` for a person, `!name@host` for a community, or a host such as `example.social` for an instance.
4. Press **Block**.

Right after you block, **Undo** takes it back.

Only people, communities and instances this server already knows about can be found here.

You cannot block yourself, an admin, or this server. You can block up to 500 people, 500 communities and 200 instances.

### Unblock

Press **Unblock** beside the name on the Blocks tab, or on the person's profile.

## Delete your account

1. Open **Settings**, then **Account**.
2. Under **Delete account**, type your username to confirm, and enter your **Password**. Without a password (next release), press **Send a code** and enter the **Code from your email** instead.
3. Press **Delete my account**.

Your profile is cleared and every session signs out. Your posts and comments stay, credited to a deleted account. Other servers are told the account is deleted. This cannot be undone.
