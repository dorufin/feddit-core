---
title: Configuration reference
description: Every environment variable feddit-core reads, with its default.
sidebar:
  order: 3
---

feddit-core reads its configuration from environment variables. Most site behaviour (registration, uploads, federation switches, the site's name and pages) is not here: admins change it in the admin pages. See [Site settings](/administering/site-settings/).

Give `web`, `worker` and `migrate` the same environment, for example one env file shared by all three. Each process reads only what it needs, and a value it does not use does no harm. Most variables are checked when they are first used, not at start, so a mistake in an optional group shows up in the log the first time that feature runs.

## Core

| Variable                 | Required | Default                              | What it does                                                                                                                                                                                                                                                                                                   |
| ------------------------ | -------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`           | Yes      | none                                 | The Postgres connection URL, such as `postgres://feddit-core:<password>@postgres:5432/feddit-core`.                                                                                                                                                                                                                    |
| `PUBLIC_ORIGIN`          | Yes      | none                                 | The instance's public origin, such as `https://example.social`. Scheme and host only (and a port, if not the default), no path. HTTPS only. **Fixed after the first start**: see below.                                                                                                                        |
| `BETTER_AUTH_SECRET`     | Yes      | none                                 | A random value of at least 32 characters, such as the output of `openssl rand -base64 48`. **Keep it stable**: see below.                                                                                                                                                                                      |
| `FEDDIT_CORE_PROCESS`        | No       | `web`                                | Which process the container starts: `web`, `worker` or `migrate`. The image's health check reads it too.                                                                                                                                                                                                       |
| `FEDDIT_CORE_TRUSTED_PROXY`  | No       | `none`                               | Where the client's address comes from: `none`, `traefik` or `cloudflare`. Any other value is an error. See [Reverse proxy and trusted proxy](/self-hosting/reverse-proxy/).                                                                                                                                    |
| `FEDDIT_CORE_RENDER_CAP`     | No       | `6,24`                               | From the release that includes the render cap: how many signed-out page renders web runs at once, and how many more may wait. `off`, a limit (the queue is then four times it) or `<limit>,<queue>`. Any other value stops web at start. See [Built-in limits](/self-hosting/limits/#signed-out-page-renders). |
| `DATABASE_POOL_MAX`      | No       | `10`                                 | Connections per pool. Each web and worker process has two pools (one for reads, one for writes), so one process can open twice this number. Make sure Postgres's `max_connections` covers every process.                                                                                                       |
| `PORT`                   | No       | `3000` (set by the image)            | The port the web process listens on.                                                                                                                                                                                                                                                                           |
| `HOST`                   | No       | `0.0.0.0` (set by the image)         | The address the web process listens on.                                                                                                                                                                                                                                                                        |
| `NODE_ENV`               | No       | `production` (set by the image)      | Leave it as the image sets it.                                                                                                                                                                                                                                                                                 |
| `FEDDIT_CORE_MIGRATIONS_DIR` | No       | `/app/migrations` (set by the image) | Where `migrate` finds the migration files. Leave it as the image sets it.                                                                                                                                                                                                                                      |

### Values you cannot change later

**`PUBLIC_ORIGIN`** is stored by the first `migrate` run. Every local account, community, post and comment gets an address under it, and other servers keep those addresses. A later `migrate` with a different value refuses to run (`the local instance is ...; PUBLIC_ORIGIN says ...`). Pick the final domain before the first start. The same host under another scheme counts as a different origin.

**`BETTER_AUTH_SECRET`** signs sessions, encrypts stored two-factor secrets, keys invite codes and signs the media proxy's image addresses. If you change it:

- everyone is signed out;
- every two-factor setup stops working;
- every invite code not yet used stops working;
- every API token stops working;
- image addresses in pages rendered afterwards change (nothing stored changes);
- (next release) a Google client secret saved in the admin pages can no longer be read, so Google sign-in stops until an admin enters the secret again.

Store it with your other secrets and back it up. Only an origin on `localhost` or a `.test` host may run without it, with a fixed development value.

## Mail

See [Mail](/self-hosting/mail/).

| Variable    | Required          | Default                    | What it does                                                             |
| ----------- | ----------------- | -------------------------- | ------------------------------------------------------------------------ |
| `SMTP_URL`  | Yes, to send mail | none                       | The SMTP server, as `smtp://host:port` or `smtps://user:password@host`.  |
| `MAIL_FROM` | No                | `<host> <no-reply@<host>>` | The sender of every message. `<host>` is the host of your public origin. |

## Google sign-in

:::note
This arrives in the next release of feddit-core.
:::

Optional. See [Google sign-in](/self-hosting/google-sign-in/).

| Variable               | Required | Default | What it does                                                                                                                                                                                                  |
| ---------------------- | -------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`     | No       | none    | The client ID of a Google OAuth client of type Web application, ending in `.apps.googleusercontent.com`. Register `<PUBLIC_ORIGIN>/auth/google/return` as its redirect URI.                                   |
| `GOOGLE_CLIENT_SECRET` | No       | none    | That client's secret. Set both variables or neither: together they take precedence over the admin Sign-in page, which then shows them read only. One set alone is ignored. Unset, admins manage Google there. |

## Atom feeds and custom code

:::note
This arrives in the next release of feddit-core.
:::

Both optional, read by web.

| Variable                     | Required | Default | What it does                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------- | -------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FEDDIT_CORE_FEED_CACHE_SECONDS` | No       | `60`    | How long, in seconds, each web process keeps a finished [Atom feed](/using/feeds-and-communities/#follow-in-a-feed-reader) in memory. `0` keeps none. A value that is not a whole number of 0 or more uses the default. Feeds are sent with `Cache-Control: public, max-age=300`, so readers and caches on the way may keep one for 5 minutes more. |
| `FEDDIT_CORE_CUSTOM_CODE`        | No       | on      | `off` sends no page the custom header, footer and CSS set on the admin [Custom code](/administering/custom-code/) tab, and keeps what is saved: the way back when custom code breaks the site. Restart web to apply it.                                                                                                                             |

## Object storage

Needed only once image uploads are on. See [Object storage](/self-hosting/object-storage/).

| Variable               | Required         | Default | What it does                                                                                          |
| ---------------------- | ---------------- | ------- | ----------------------------------------------------------------------------------------------------- |
| `S3_ENDPOINT`          | Yes, for uploads | none    | The S3 API URL of your object store. feddit-core uses path-style addresses (`<endpoint>/<bucket>/<key>`). |
| `S3_BUCKET`            | Yes, for uploads | none    | The bucket for uploaded images. It must already exist.                                                |
| `S3_REGION`            | Yes, for uploads | none    | The region your store expects, such as `us-east-1`, or `auto` where the store asks for it.            |
| `S3_ACCESS_KEY_ID`     | Yes, for uploads | none    | The access key id.                                                                                    |
| `S3_SECRET_ACCESS_KEY` | Yes, for uploads | none    | The secret key.                                                                                       |

## Image scanning

Needed only once image uploads are on. See [Image scanning](/self-hosting/image-scanning/).

| Variable                         | Required         | Default                              | What it does                                                                                                                                                                              |
| -------------------------------- | ---------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARACHNID_USERNAME`              | Yes, for uploads | none                                 | The scanning service's user name. Set both or neither.                                                                                                                                    |
| `ARACHNID_PASSWORD`              | Yes, for uploads | none                                 | The scanning service's password. Set both or neither.                                                                                                                                     |
| `ARACHNID_BASE_URL`              | No               | `https://shield.projectarachnid.com` | The scanning API's address. HTTPS only (plain HTTP only on a loopback address), with no user name or password in it.                                                                      |
| `MEDIASCAN_TIMEOUT_MS`           | No               | `8000`                               | How long, in milliseconds, the whole scan of a new upload may take. A whole number of at least 1.                                                                                         |
| `MEDIASCAN_UNDECIDED_PURGE_DAYS` | No               | `7`                                  | Days a quarantined image waits for an admin's decision before it is blocked and its bytes deleted. A whole number of at least 1.                                                          |
| `MEDIASCAN_LOCAL_ONLY`           | No               | unset                                | `1` checks uploads against the local hash list only and calls no scanning service. Any value but `1`, `0` or empty is an error. For development and tests: leave it unset on a real site. |

## Edge cache

Optional. Set both or neither. See [Edge cache](/self-hosting/edge-cache/).

| Variable                 | Required | Default | What it does                                                              |
| ------------------------ | -------- | ------- | ------------------------------------------------------------------------- |
| `CLOUDFLARE_ZONE_ID`     | No       | none    | The zone id of the cache in front of the site: 32 hexadecimal characters. |
| `CLOUDFLARE_PURGE_TOKEN` | No       | none    | An API token that may only purge that zone's cache.                       |

A missing or malformed pair keeps edge caching off. The log names the variables, never their values.

## Backup service

Read only by the backup tool, which runs as a service of its own. See [Backups and restore](/self-hosting/backups/).

| Variable                                                 | Required | Default                 | What it does                                                                                                                                                    |
| -------------------------------------------------------- | -------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                           | Yes      | none                    | The database to back up: the same value as web's.                                                                                                               |
| `BACKUP_S3_ENDPOINT`                                     | Yes      | none                    | The backup store's S3 API, as an origin only (scheme, host, port). HTTPS only.                                                                                  |
| `BACKUP_S3_BUCKET`                                       | Yes      | none                    | The backup bucket. It must not be the media bucket.                                                                                                             |
| `BACKUP_S3_REGION`                                       | Yes      | none                    | The backup store's region.                                                                                                                                      |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | Yes      | none                    | A key limited to the backup bucket. It must not be the media key.                                                                                               |
| `S3_BUCKET`                                              | Yes      | none                    | The media bucket's name, so the tool can refuse a backup bucket that is the same.                                                                               |
| `S3_ACCESS_KEY_ID`                                       | No       | none                    | The media key's id, so the tool can refuse it as the backup key.                                                                                                |
| `BACKUP_S3_ALLOW_PLAIN_HTTP`                             | No       | unset                   | `1` (the only value besides unset) allows an `http://` endpoint. Use it only for a store on a private network that never carries the backups over the internet. |
| `SMTP_URL`, `MAIL_FROM`                                  | No       | none                    | As for web. Needed, with `BACKUP_ALERT_TO`, for overdue alerts.                                                                                                 |
| `BACKUP_ALERT_TO`                                        | No       | none                    | One email address that gets an alert when a backup is overdue. Without it, the service runs without alerts and says so at start.                                |
| `TMPDIR`                                                 | No       | `/tmp`                  | Where each run writes its file before uploading it (under `feddit-core-backup`). It needs room for one dump.                                                        |
| `PG_DUMP`, `PG_RESTORE`                                  | No       | `pg_dump`, `pg_restore` | The Postgres client tools to use. The backup image includes version 17.                                                                                         |

## Development only

These exist for working on feddit-core. Leave them unset on a real site.

| Variable                    | What it does                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------ |
| `FEDDIT_CORE_ALLOW_HTTP_ORIGIN` | `1` accepts an `http://` public origin, and only with a `localhost` or `.test` host. |
| `FEDDIT_CORE_UI_KIT`            | `1` turns on the component gallery at `/kit`. It answers 404 otherwise.              |
| `VITE_USE_POLLING`          | `1` makes the development server watch files by polling. Not read by the image.      |
