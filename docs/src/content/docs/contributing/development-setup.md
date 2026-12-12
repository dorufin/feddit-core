---
title: Development setup
description: How to run feddit-core locally for development.
sidebar:
  order: 1
---

This page takes you from a fresh clone to the app running on your machine, with its own database.

## What you need

- **Node.js 24**, version 24.19.0 or later within 24 (`.nvmrc`, and `engines` in `package.json`). The repository's `.npmrc` sets `engine-strict`, so pnpm refuses to install on another version.
- **pnpm 10.33.0**, the version `packageManager` in `package.json` names. With Corepack enabled (`corepack enable`), that version is used for you.
- **Docker** with Compose, for the local services.

Then install the dependencies from the repository root:

```sh
pnpm install
```

## Local services

`compose.yaml` runs everything the app talks to, bound to 127.0.0.1 only:

| Service       | What for                                 | Ports                               | Credentials                      |
| ------------- | ---------------------------------------- | ----------------------------------- | -------------------------------- |
| PostgreSQL 17 | The database                             | 18432                               | `feddit-core` / `feddit-core`            |
| MinIO         | S3-compatible object storage for uploads | 18490 (S3 API), 18491 (web console) | `feddit-core` / `feddit-core-dev-secret` |
| Mailpit       | Catches every mail the app sends         | 18425 (SMTP), 18426 (web inbox)     | none                             |

Start them and wait until they are healthy:

```sh
docker compose up -d --wait
```

Mail the app sends, such as address verification and password resets, shows up in Mailpit's inbox at `http://127.0.0.1:18426`.

## Your lane: a database and a port of your own

One Postgres serves every checkout on your machine. A **lane** is one developer environment on it: its own database, its own test database, its own app port and its own upload bucket name. `scripts/lane.sh` sets one up and prints the environment variables for it. Load them into your shell like this:

```sh
lane_env=$(sh scripts/lane.sh g0) && eval "$lane_env"
```

The script starts Postgres if it is not running, creates the database `feddit_core_g0` if it is missing, applies every pending migration, and then prints the exports:

| Variable                                                                            | Value for `g0`                                              |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `FEDDIT_CORE_LANE`                                                                      | `g0`, the lane's name                                       |
| `PORT`                                                                              | `18300`, the port the app listens on                        |
| `DATABASE_URL`                                                                      | the lane database, `feddit_core_g0`                             |
| `TEST_DATABASE_URL`                                                                 | `feddit_core_g0_test`, which every test run drops and recreates |
| `PUBLIC_ORIGIN`                                                                     | `https://g0.feddit-core.test`                                   |
| `SMTP_URL`                                                                          | Mailpit                                                     |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | MinIO, with the bucket `feddit-core-g0`                         |

Run the line again in every new terminal. The two-step form matters: a bare `eval "$(sh scripts/lane.sh g0)"` would hide a failure, while this one stops, and the script says that nothing was exported.

Lane names are a fixed set in `scripts/lane.sh`, each mapped to its own port between 18300 and 18399; any other name is refused. Use one name per checkout, and a different one for a second checkout that runs at the same time, so the two never share a database or a port.

:::caution
Background work reads only events older than the oldest open write transaction on the whole Postgres server. A transaction you leave open in a `psql` session, in any lane's database, stalls the background work of every lane. The worker warns when such a transaction has been open for more than 30 seconds, and names its process and database.
:::

If the script fails with a `MigrationHistoryError`, your database was migrated from older migration files. It prints the command that drops the lane database so the next run recreates it. That deletes the lane's data.

The script names an upload bucket but does not create it. The browser tests that store uploads create it when they need it.

## Run the app

```sh
pnpm dev
```

This runs `pnpm gen` (see [generated registries](/contributing/architecture/#generated-registries)) and then the development server on `http://127.0.0.1:$PORT`, 18300 for `g0`.

`pnpm dev` starts the web process only. The outbox consumers and the scheduled jobs, federation delivery among them, run in a separate worker process (`packages/web/src/worker.ts`). `pnpm build` bundles it to `packages/web/dist/processes/worker.mjs`, which is what the production image runs.

How an instance gets its first admin account is in [First admin](/self-hosting/first-admin/).

## The component gallery

The app has a gallery of its components and their states at `/kit`. It is off unless the server runs with `FEDDIT_CORE_UI_KIT=1`, and answers 404 otherwise:

```sh
FEDDIT_CORE_UI_KIT=1 pnpm dev
```

`/kit/<key>` shows one composition in each of its states. The browser tests turn the gallery on for the server they start, and [UI rules](/contributing/ui-rules/#the-gallery-and-state-pages) explains how to add a page to it.

## Everyday commands

All of these run from the repository root.

| Command               | What it does                                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm gen`            | Writes the generated registries and the route tree                                                                                                   |
| `pnpm dev`            | `pnpm gen`, then the development server                                                                                                              |
| `pnpm build`          | `pnpm gen`, then a production build of every package                                                                                                 |
| `pnpm typecheck`      | `pnpm gen`, then TypeScript across the workspace                                                                                                     |
| `pnpm lint`           | `pnpm gen`, then the boundary rules (`lint:boundaries`), the UI guard (`lint:mux`), `oxlint --deny-warnings` and `prettier --check .`, in that order |
| `pnpm test`           | `pnpm gen`, then the unit and database tests (Vitest)                                                                                                |
| `pnpm e2e`            | The browser suite (Playwright) against the production build                                                                                          |
| `pnpm check`          | Build, typecheck, lint and test, in that order                                                                                                       |
| `pnpm format`         | Prettier, writing its fixes                                                                                                                          |
| `pnpm db:generate`    | A migration from changed table definitions                                                                                                           |
| `pnpm db:migrate`     | Applies pending migrations to `DATABASE_URL`                                                                                                         |
| `pnpm db:drift`       | Fails when the tables and the migrations disagree                                                                                                    |
| `pnpm openapi <file>` | Writes the API's OpenAPI document to a file, with no server or database (next release)                                                               |

[Testing](/contributing/testing/) covers the two test suites, and [Sending a change](/contributing/sending-a-change/) the checks to run before a pull request.
