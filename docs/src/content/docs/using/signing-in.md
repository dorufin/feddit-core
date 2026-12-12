---
title: Signing up and signing in
description: How to create an account and sign in with Google, a code or link from your email, or a password, and how the fediverse handle step works.
sidebar:
  order: 0
---

:::note
This arrives in the next release of feddit-core.
:::

There are three ways into an account:

- **Google**, with **Continue with Google**, when the site offers it;
- **your email**: the site sends you a code and a link, and either one signs you in;
- **a password**, if your account has one.

A password is optional. An account made with Google or an emailed code has none, and you can add one later in [Security](/using/profile-and-settings/#sign-in-methods). Whichever way you use, two-factor sign-in still asks for its code.

Until the next release, you sign in with your email or handle and your password, and sign up from an invite link.

## Sign in

1. Open **Sign in**.
2. Press **Continue with Google**, or enter your **Email or handle** and press **Continue**.

With an address or handle, the next page is **Check your email**. A handle can be written as `rowan`, `@rowan` or `@rowan@example.social`; the mail goes to the address of that account.

To sign in with a password instead, press **Use your password** on the sign-in page, or **Use your password instead** on **Check your email**.

### Check your email

The email has a link and a 6 digit code. Use either one:

- **The code**: enter it in **Code** on the page where you asked, and press **Continue**. It works only in the browser where you asked for it.
- **The link**: open it in any browser. The page it opens, **Continue to** your site's name, asks you to press **Continue**, then signs you in in that browser.

The code and the link work once, for 15 minutes, and using one ends the other. Five wrong codes end the code: press **Start again** and ask for a new email.

- **Send a new code** sends a fresh email. The newest code is the one to use.
- **Start again** goes back to the sign-in page, for example when the code has expired.

If the email does not come, check your spam folder, wait a few minutes and press **Send a new code**, or sign in another way.

If too many wrong codes were entered for your address in one day, the email carries only the link, and the link still works.

### After you sign in

- If your account has [two-factor sign-in](/using/profile-and-settings/#two-factor-sign-in) on, the site then asks for your **Two-factor code**.
- If your account's email address had never been confirmed, the first sign-in with an emailed code, a link or Google confirms it, and removes the account's old password, sessions, API tokens and two-factor setup. A page, **You are signed in**, tells you so, with **Add a password in Security**.

## Sign in with Google

**Continue with Google** appears on the sign-in and sign-up pages only when the site's admins have set Google up. It takes you to Google, then back here:

- If your Google account is linked to an account here, you are signed in.
- Otherwise, if Google has confirmed your Google address and an account here uses that address, you are signed in to that account. Google is then linked to it, unless the account already has another Google account linked or has two-factor sign-in on. You can [link Google yourself](/using/profile-and-settings/#link-or-unlink-google) in Security.
- If no account here uses that address, you go on to [Finish your account](#finish-your-account), as when signing up.

What you may see instead:

| Message                                                                    | What it means                                                                                                                  |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| "Google sign-in was cancelled. You are not signed in."                     | You stopped at Google's page. Try again, or **Sign in another way**.                                                           |
| "Google sign-in did not work. Try again."                                  | Something went wrong between Google and the site.                                                                              |
| "Google has not confirmed this email address. Sign in another way."        | Google says your address is not verified, so it cannot sign you in or make an account.                                         |
| "This Google account is linked to another account here."                   | Shown when you link Google in Security: that Google account already belongs to another account here.                           |
| "No account here uses your Google address, and sign-up is paused for now." | No account uses that address and new accounts are paused. If you have an account under another address, **Sign in with that**. |

The site asks Google for your Google account ID, your email address, whether Google has confirmed it, and your name. See the site's privacy policy for what it keeps.

## Sign up

You need an invite code to create an account. An invite link opens a page with **Continue to sign up**, which carries the code with it.

1. On **Create your account**, press **Continue with Google**, or enter your **Email** and press **Continue**.
2. With an email, enter the code on **Check your email**, or open the link. The email is titled "Create your example.social account", with your site's name.
3. Fill in [Finish your account](#finish-your-account).

If an account already uses the address, the code, the link or Google signs you in to it instead.

When sign-up is paused, the sign-up page says "Sign-up is paused for now." instead of the form.

### Finish your account

Google or the emailed code only confirms your address. This step makes the account. At the top it says how the address was confirmed: "Email confirmed" or "Signed in with Google as" and the address.

1. **Invite code**: filled in when you came from an invite link. A valid code shows who invited you and how many uses are left.
2. **Username**: letters, numbers and underscores, 50 at most. The page shows the handle you will get, such as `@rowan@example.social`. It cannot be changed later.
3. **Date of birth**: you must be 16 or older. The site keeps that you declared it, and when, not your date of birth.
4. Tick the box to agree to the terms, privacy policy and community rules.
5. Press **Create account**.

You are signed in to your new account, without a password. Add one in [Security](/using/profile-and-settings/#sign-in-methods) if you want one.

The step lasts 30 minutes. After that, or if you press **Start again** beside "Not you?", you go back to the sign-up page.

If you enter a date of birth under 16, the page says "You can't create an account", and this browser cannot try again for 24 hours.

## Forgot password

**Forgot password** is on the password page. It sends a link that works for one hour. On an account without a password, the link sets one. You can always sign in with an emailed code instead.
