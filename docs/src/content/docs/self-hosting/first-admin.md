---
title: First admin
description: How to create the first administrator account on a new instance and turn on two-factor.
sidebar:
  order: 4
---

A new instance has no accounts, and sign-up needs an invite. Create the first site admin with the script that ships in the image, then sign in and turn on two-factor.

## Create the admin

Run this after the first `migrate`. The script needs `DATABASE_URL` and `BETTER_AUTH_SECRET`, so run it with the same environment as web. It reads the password from standard input, so the password never appears in the process list.

With the compose file from [Install with Docker](/self-hosting/install-with-docker/):

```sh
read -rs ADMIN_PASSWORD
printf '%s' "$ADMIN_PASSWORD" | docker compose run --rm -T --no-deps web \
  node /app/processes/admin.mjs alice alice@example.social
unset ADMIN_PASSWORD
```

Replace `alice` with the admin's user name and `alice@example.social` with their email address. The password must be 12 to 128 characters.

Without compose, run the image once with the same environment file:

```sh
printf '%s' "$ADMIN_PASSWORD" | docker run -i --rm --env-file feddit-core.env \
  feddit-core:local node /app/processes/admin.mjs alice alice@example.social
```

The container must reach the database, so add `--network` if Postgres is on a Docker network.

On success it prints `admin alice created (actor <id>)`.

What the script does:

- It creates the account with the site admin role and marks the email address as verified, because you typed it.
- It records that the admin is 16 or older.
- It refuses when the instance already has an admin, and prints `admin not created: admin.exists`.

## Turn on two-factor

An admin counts as one only with two-factor on and in a session that passed it. Until then, every admin action is refused.

1. Sign in at your domain with the new account.
2. Open `/settings/security`.
3. Turn on two-factor: type your password, scan the code with an authenticator app, and confirm with a code from the app.

Confirming the setup counts as passing two-factor for that session, so the admin pages work straight away. A session that signed in before two-factor was on does not count: sign in again there, with a code. How two-factor works for every account is in [Profile and settings](/using/profile-and-settings/).

Two-factor secrets are encrypted with `BETTER_AUTH_SECRET`. If that value changes, every two-factor setup stops working. See [Configuration reference](/self-hosting/configuration/#values-you-cannot-change-later).

## Next

Set up the site in the admin pages: [Site settings](/administering/site-settings/) and [Registration and invites](/administering/registration-and-invites/).
