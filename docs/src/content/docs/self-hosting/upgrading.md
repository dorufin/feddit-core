---
title: Upgrading
description: How to move an instance to newer feddit-core code and run its migrations.
sidebar:
  order: 11
---

feddit-core does not publish numbered releases or prebuilt images yet. You upgrade by building the image again from newer code in the repository, running its migrations, and restarting web and worker.

## Before you start

1. Read the changes since the code you run now.
2. Take a backup, or check that the last one is recent:

   ```sh
   docker compose exec backup node tools/cutover/src/cli.ts backup-status
   ```

   Migrations only move forward. There is no command that undoes one, so the backup is your way back.

## Upgrade

1. Get the newer code and build the image:

   ```sh
   cd feddit-core
   git pull
   docker build -t feddit-core:local .
   ```

   If you run the backup service, rebuild its image too: `docker build -f tools/cutover/Dockerfile -t feddit-core-backup:local .`

2. Run the migrations:

   ```sh
   docker compose run --rm migrate
   ```

   It prints `migrations applied`. Running it again is safe: it finds nothing pending. Two migrate runs started together wait for each other instead of racing.

3. Restart web and worker on the new image:

   ```sh
   docker compose up -d
   ```

Run migrate before the new web and worker start, every time. The compose file in [Install with Docker](/self-hosting/install-with-docker/) makes web and worker wait for migrate, so `docker compose up -d` alone also works.

## Check after the upgrade

- `curl https://example.social/readyz` prints `ready`.
- The worker's log shows `worker: running outbox consumers` and no `worker: crashed`.
- Sign in, open a community, and check that a remote server still sees your instance: see [Health checks](/self-hosting/health-checks/).

## Messages you may see

**`this database was migrated from different migration files`.** Migrate refuses to run because the database has migrations applied that this build does not have, older than this build's newest. This happens when the database was migrated by a different line of the code. Migrate changes nothing in that case. Go back to the build that migrated it, or restore a backup.

Applied migrations newer than everything in the build do not stop an older build's migrate. That does not make rolling back the code safe: the database stays as the newer migrations left it, and older code may not work with it. To go back, restore the backup you took before the upgrade.

**`outbox prune: cursor <name> has not moved in 7 days and no consumer of this worker has that name`.** A background consumer was renamed or removed by the upgrade, and its old position still holds back the clean-up of old outbox events. Once every worker runs the new code, delete that row:

```sh
docker compose exec postgres psql -U feddit-core -d feddit-core \
  -c "delete from outbox_cursors where consumer = '<old name>';"
```

Never delete the row of a consumer that still runs: it would start again from its starting point, and the edge cache's purge consumer would lose takedowns.

## Keep transactions short

The worker only hands consumers events older than the oldest open write transaction on the database. A long transaction, such as a `psql` session left idle inside `begin`, delays all background work. The worker logs a warning naming the transaction when it holds things back for more than 30 seconds.
