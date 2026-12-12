---
title: Sign-in and Google
description: The Sign-in tab, how members sign in, and how to set up, turn off or remove Google sign-in.
sidebar:
  order: 5
---

:::note
This arrives in the next release of feddit-core.
:::

Members sign in with a code or link sent to their email, with a password if they added one, or with Google when you offer it. How it looks to them is in [Signing up and signing in](/using/signing-in/).

The **Sign-in** tab (`/admin/sign-in`) shows these ways in. Like every admin page, it needs a session signed in with two-factor. See [Admin access](/administering/admin-access/).

## The Sign-in tab

Under **Ways to sign in**, one row each:

| Row            | Badge                                                                     | What it means                                                                                   |
| -------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Email code** | **Always on**                                                             | A code or a link to the member's address. It cannot be turned off.                              |
| **Password**   | **Optional**                                                              | Members add one under Security. Accounts made with Google or an emailed code start without one. |
| **Google**     | **On**, **Off**, **Set by the server**, **Not set up** or **Not working** | Whether members are offered **Continue with Google**. See below.                                |

The Google row also shows the start of the client ID and how many members have Google linked, with **Set up** or **Edit**, which opens the Google page.

While Google is not set up, **Before you set up Google** under the rows shows the **Authorized redirect URI** to register with Google, with **Copy** and **Open OAuth clients**.

| Badge                 | Meaning                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **On**                | Saved here and offered to members.                                                                                       |
| **Off**               | Saved here, but **Offer Google sign-in** is off. Members with Google linked sign in by email code or password meanwhile. |
| **Set by the server** | The server's environment holds the client ID and secret. See [Google sign-in](/self-hosting/google-sign-in/).            |
| **Not set up**        | No client ID or secret is saved.                                                                                         |
| **Not working**       | The saved secret can no longer be read, so nobody is offered Google. Replace the secret and save.                        |

## Set up Google

First create an OAuth client in Google Cloud, as [Google sign-in](/self-hosting/google-sign-in/) describes. Then:

1. On the Sign-in tab, press **Set up** on the Google row.
2. Enter the **Client ID**. It ends in `.apps.googleusercontent.com`.
3. Enter the **Client secret**.
4. Leave **Offer Google sign-in** on. It "Shows Continue with Google on sign in and sign up."
5. Press **Save**.

The page says "Saved." If something was refused, it says "Nothing was saved." and marks the field.

After saving, the secret shows only as **Saved**, "Never shown again." To change it, press **Replace**, enter the new secret and save.

### Update your privacy page

While Google is offered, the Sign-in tab and the Google page remind you: "Your privacy page must say that you offer Google sign-in." **Edit the privacy page** opens it in the Pages editor. Say that people who choose Google sign-in let Google learn that they use your site, and that you receive their Google account ID, email address and name. See [Pages and operator details](/administering/legal-pages/).

## Turn Google off or remove it

- **Turn it off for now:** switch **Offer Google sign-in** off and press **Save**. **Continue with Google** disappears at once, including for someone partway through. The client ID and secret stay saved, and links stay in place.
- **Remove the credentials:** press **Remove credentials**. A step, "Remove the Google credentials?", shows the client ID and how many members have Google linked, and how many of them have no password. Press **Remove credentials** again to confirm, or **Cancel**.

Either way, members keep their accounts and their Google link. Those who signed in only with Google sign in with an emailed code instead. If you set Google up again, their links work again.

## When the server sets it

If the server's environment sets both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, they take precedence. The Google page is then read only, with the notice **Set by the server**: it shows the client ID, never the secret. To manage Google here, remove both from the server's environment.

If only one of the two is set, it is ignored and the settings on this page apply. The page names it under "A server variable is set on its own".

## The modlog

Saving or removing Google's settings writes a settings change to the modlog, which only admins see. It records the client ID and the switch before and after. The secret appears only as saved, replaced or none, never its value. See [The modlog for admins](/administering/modlog/).
