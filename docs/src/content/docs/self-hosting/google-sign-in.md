---
title: Google sign-in
description: How to create a Google OAuth client and give it to feddit-core, so members can use Continue with Google.
sidebar:
  order: 6
---

:::note
This arrives in the next release of feddit-core.
:::

Google sign-in is optional. Without it, members sign in with a code or link sent by email, or a password, so [mail](/self-hosting/mail/) matters more than Google does.

With it, members see **Continue with Google** on the sign-in and sign-up pages, and can link Google to their account in Security. feddit-core reads the Google account's ID, its email address, whether Google has confirmed that address, and the name. Pages never load Google's scripts: the browser goes to Google and comes back.

## Create the OAuth client

In the Google Cloud console, in a project of your own:

1. Set up the consent screen (Google Auth Platform): the app name members will see, a support email, your site's domain, and the audience **External**.
2. Under **Clients**, create a client of type **Web application**.
3. Under **Authorized redirect URIs**, add your public origin followed by `/auth/google/return`:

   ```text
   https://example.social/auth/google/return
   ```

   It must match `PUBLIC_ORIGIN` exactly. The admin Sign-in tab shows this address, with **Copy**.

4. Create the client, and keep its client ID and client secret.

Google may ask you to verify the app before people outside your own Google organization can use it. Follow Google's own instructions for that.

## Give feddit-core the client

Choose one of two ways:

- **In the admin pages.** An admin enters the client ID and secret under **Sign-in**, then **Google**. The secret is stored encrypted in the database, with a key derived from `BETTER_AUTH_SECRET`. See [Sign-in and Google](/administering/sign-in/).
- **In the environment.** Set both on web:

  ```sh
  GOOGLE_CLIENT_ID=<id>.apps.googleusercontent.com
  GOOGLE_CLIENT_SECRET=<secret>
  ```

  Set both or neither. When both are set, they take precedence over what is saved in the admin pages, and the admin page shows them read only. A single one is ignored, and the admin page names it.

What an admin saves takes effect at once. A change to the environment takes effect when web restarts with it.

If you change `BETTER_AUTH_SECRET`, a secret saved in the admin pages can no longer be read and Google sign-in stops, with the badge **Not working**. Enter the secret again.

## Update the privacy page

When Google learns who signs in to your site, your privacy policy must say so. Edit it under **Pages** in the admin pages. **Add the shipped drafts** never replaces a page that already exists, so edit yours yourself. See [Pages and operator details](/administering/legal-pages/).

## Check it

1. Signed out, open the sign-in page. **Continue with Google** is there.
2. Sign in with a Google account whose address an account on your site uses, or that you link in Security first.

If Google shows an error about the redirect URI, compare the address in the Google client with the one on the admin Sign-in tab, character for character.
