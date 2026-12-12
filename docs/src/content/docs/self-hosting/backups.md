---
title: Backups and restore
description: What to back up and how to restore an instance from a backup.
sidebar:
  order: 11
---

A feddit-core instance keeps almost everything in Postgres. Back up the database every day, keep the deletion ledger more often, and keep your secrets safe.

## What to back up

| What                         | Why                                                                                                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Postgres database        | Accounts, communities, posts, comments, settings, the instance's signing keys, the federation queues. A custom-format dump (`pg_dump -Fc`) is enough.                        |
| The deletion ledger          | A record, inside the database, of every deletion that must survive a restore, such as content deleted by remote servers. Export it more often than the full dump: see below. |
| `BETTER_AUTH_SECRET`         | Without the same value, every session, two-factor setup, API token and unused invite code from the backup stops working.                                                     |
| `PUBLIC_ORIGIN`              | A restored database only works under the origin it was created with.                                                                                                         |
| The media bucket             | Uploaded images, if uploads are on. The database backup does not include them. Use your object store's own versioning or replication.                                        |
| The rest of your environment | The remaining variables in your env file, so you can start the same services again.                                                                                          |

Keep backups somewhere other than the host they protect, and keep them private: a dump holds email addresses, password hashes and the instance's private keys.

### Why the deletion ledger matters

A restore brings back everything as it was when the dump was taken. If a remote author deleted a post after that, the restored database would show it again, and your server would serve content its author deleted. feddit-core writes each such deletion to an append-only ledger. A restore re-applies the ledger exported after the dump, so nothing deleted before the incident comes back. The more often you export it, the less is lost.

## The backup tool

The repository includes a backup tool that runs as a small service of its own, next to web and worker. It is built from its own Dockerfile, `tools/cutover/Dockerfile`, which includes the Postgres 17 client tools. It:

- dumps the database every day at 16:00 UTC (`pg_dump -Fc`) and exports the deletion ledger every hour at five past;
- uploads each one to an S3-compatible backup bucket, reads it back to check it, and only then records it as the last good one;
- never deletes or overwrites a backup in the bucket. Set an expiry rule on the bucket for retention;
- mails one address when a backup is overdue (no good dump for 26 hours, or no good ledger export for 2 hours), at most once a day per kind.

Use a bucket and key of their own for backups. The tool refuses to run when the backup bucket is the media bucket, or the backup key is the media key.

### Set it up

1. Build the image from the repository root:

   ```sh
   docker build -f tools/cutover/Dockerfile -t feddit-core-backup:local .
   ```

2. Create a backup bucket and a key limited to it, with object read and write. Where your store allows it, leave delete out, and add a retention lock on the `backups/` and `ledger/` prefixes.
3. Add a service to your compose file:

   ```yaml
   backup:
     image: feddit-core-backup:local
     env_file: backup.env
     command: ['node', 'tools/cutover/src/cli.ts', 'backup-schedule']
     depends_on:
       postgres:
         condition: service_healthy
     restart: unless-stopped
   ```

4. Write `backup.env`:

   ```sh
   DATABASE_URL=postgres://feddit-core:<database password>@postgres:5432/feddit-core
   BACKUP_S3_ENDPOINT=https://s3.example.net
   BACKUP_S3_BUCKET=example-social-backups
   BACKUP_S3_REGION=us-east-1
   BACKUP_S3_ACCESS_KEY_ID=<backup key id>
   BACKUP_S3_SECRET_ACCESS_KEY=<backup secret>
   # The media bucket and key, so the tool can refuse them as backup targets.
   S3_BUCKET=example-social-media
   S3_ACCESS_KEY_ID=<media key id>
   # Overdue alerts.
   SMTP_URL=smtps://<user>:<password>@smtp.example.net
   MAIL_FROM=example.social <no-reply@example.social>
   BACKUP_ALERT_TO=ops@example.social
   ```

   `S3_BUCKET` is required even if uploads are off: use the name your media bucket has or will have.

5. Start it and read its log:

   ```sh
   docker compose up -d backup
   docker compose logs backup
   ```

   It prints whether alert mail is on, then `backup schedule started ...`. On an empty bucket it runs a ledger export and a dump straight away.

Give the service enough free disk in its temporary folder for one dump.

### Check that it runs

```sh
docker compose exec backup node tools/cutover/src/cli.ts backup-status
```

It prints the last good dump and ledger export, checked against the bucket, and exits with 1 when either is missing, stale or does not match. To run one now, use `backup-run backup` or `backup-run ledger`.

## Restore

:::caution[Draft]
Step 5, stopping web and worker and pointing the services at the restored database, has not been verified yet. It is written from general practice, not from a restore run with this setup. Check that the site serves the restored data before you rely on it.
:::

Restore into a **new** database. The restore command refuses an existing one.

1. If the old database still answers, export the ledger one last time, so the newest deletions are included:

   ```sh
   docker compose exec backup node tools/cutover/src/cli.ts backup-run ledger
   ```

2. Fetch the last good dump and ledger export from the bucket:

   ```sh
   docker compose exec backup node tools/cutover/src/cli.ts backup-fetch --dir /tmp/cutover/fetch
   ```

   It prints the two file paths. To pick older ones, add `--object backups/<time>.dump` and `--ledger-object ledger/<time>.json`.

3. Optionally, rehearse first. The drill restores into a temporary database, re-applies the ledger, compares row counts, and drops it:

   ```sh
   docker compose exec backup node tools/cutover/src/cli.ts drill \
     --db postgres://feddit-core:<database password>@postgres:5432/feddit-core \
     --dir /tmp/cutover/drill \
     --backup <backup file> --ledger <ledger file>
   ```

   It exits with 0 when the counts match. They differ where the live database changed since the backup.

4. Restore into a new database and re-apply the ledger. The command creates the database the URL names, so the database user needs permission to create databases. If the restore fails, it drops what it created.

   ```sh
   docker compose exec backup node tools/cutover/src/cli.ts restore \
     --backup <backup file> --ledger <ledger file> \
     --db postgres://feddit-core:<database password>@postgres:5432/feddit_core_restored
   ```

5. Stop web and worker. Point `DATABASE_URL` in `feddit-core.env` and `backup.env` at the restored database, keep the same `PUBLIC_ORIGIN` and `BETTER_AUTH_SECRET` as before, and start everything again with `docker compose up -d`. Migrate runs first, as on any start.
6. Remove the fetched files: `rm -rf /tmp/cutover/fetch /tmp/cutover/drill` inside the backup container.

### Restore with the tool, not plain `pg_restore`

The `restore` command does two things a plain `pg_restore` does not:

- It re-applies the deletion ledger.
- On a different Postgres server than the one the dump came from, it renumbers the outbox so the worker keeps reading new events in order. Without that, the worker skips new events until the new server's transaction counter catches up with the old one.

If you did restore with plain `pg_restore` onto another server, the worker detects it and stops deleting old outbox events, logging `outbox prune: held since <time>: <why>` on every hourly run. The hold stays even after the new server's counter passes the old one, because events written in between are still unread. Clear it only once you have confirmed that every consumer has read past those events:

```sql
delete from outbox_cursors where consumer = 'remote.prune.hold';
```

## Without the tool

If you use your own backup system, keep the same shape:

- a daily `pg_dump -Fc` of the database, with client tools of version 17 or newer;
- a frequent export of the ledger in the format the restore reads, which the tool's one-off command writes:

  ```sh
  node tools/cutover/src/cli.ts ledger-export --db <database url> --out <file>
  ```

- restores done with the tool's `restore` command, which takes any `pg_dump -Fc` file and a ledger export, so the ledger is re-applied and the outbox fits the server.

The tool's `backup --db <database url> --out <file>` command writes a dump the same way the schedule does.
