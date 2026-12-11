---
title: Install with Docker
description: How to build the feddit-core image and run a small instance with Docker Compose.
sidebar:
  order: 2
  badge:
    text: Draft
    variant: caution
---

This page sets up a small instance on one host with Docker Compose: web, worker, a one-off migrate, and Postgres. Mail and object storage are outside services you point it at.

:::caution[Draft]
The steps on this page were written from the source and have not been run yet. The image build, the compose file, the start and check commands, and the log lines and answers they are said to give are all unverified. Expect to adapt them, and check each step's result yourself.
:::

Read [Requirements and architecture](/self-hosting/requirements/) first. You need your final domain before the first start.

## 1. Build the image

:::caution[Draft]
This build command has not been run yet.
:::

The project does not publish a prebuilt image. Build it from the repository:

```sh
git clone <feddit-core repository URL> feddit-core
cd feddit-core
docker build -t feddit-core:local .
```

The build installs the dependencies, builds the app, and produces one image with the web server, the worker, the migrate command and the first-admin script. It runs as the unprivileged `node` user and listens on port 3000.

## 2. Write the environment file

Create a folder for the deployment, outside the repository, and put a `feddit-core.env` file in it. Keep this file private: it holds secrets.

```sh
# feddit-core.env
DATABASE_URL=postgres://feddit-core:<database password>@postgres:5432/feddit-core
PUBLIC_ORIGIN=https://example.social
BETTER_AUTH_SECRET=<output of: openssl rand -base64 48>
FEDDIT_CORE_TRUSTED_PROXY=traefik

SMTP_URL=smtps://<user>:<password>@smtp.example.net
MAIL_FROM=example.social <no-reply@example.social>
```

- Set `FEDDIT_CORE_TRUSTED_PROXY` to match your reverse proxy. Read [Reverse proxy and trusted proxy](/self-hosting/reverse-proxy/) before you choose a value: the wrong one weakens the built-in limits.
- Add the `S3_*` and scanning variables later, when you turn on uploads.

Every variable is in the [Configuration reference](/self-hosting/configuration/).

## 3. Write the compose file

:::caution[Draft]
This compose file has not been run yet. Its services, conditions and health check are written from the source, not tested.
:::

Put this `compose.yaml` beside `feddit-core.env`. It is an example to adapt, not a tested production file: change the password, the port binding and the restart policies to suit your host.

```yaml
name: feddit-core

services:
  postgres:
    image: postgres:17
    environment:
      POSTGRES_USER: feddit-core
      POSTGRES_PASSWORD: <database password>
      POSTGRES_DB: feddit-core
    volumes:
      - postgres:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD', 'pg_isready', '-U', 'feddit-core', '-d', 'feddit-core']
      interval: 5s
      retries: 30
    restart: unless-stopped

  # Runs once and exits: applies migrations, and on the first run
  # creates the instance from PUBLIC_ORIGIN.
  migrate:
    image: feddit-core:local
    env_file: feddit-core.env
    environment:
      FEDDIT_CORE_PROCESS: migrate
    depends_on:
      postgres:
        condition: service_healthy
    restart: 'no'

  web:
    image: feddit-core:local
    env_file: feddit-core.env
    environment:
      FEDDIT_CORE_PROCESS: web
    ports:
      # Only the reverse proxy on this host should reach it.
      - '127.0.0.1:3000:3000'
    depends_on:
      postgres:
        condition: service_healthy
      migrate:
        condition: service_completed_successfully
    restart: unless-stopped

  worker:
    image: feddit-core:local
    env_file: feddit-core.env
    environment:
      FEDDIT_CORE_PROCESS: worker
    depends_on:
      postgres:
        condition: service_healthy
      migrate:
        condition: service_completed_successfully
    restart: unless-stopped

volumes:
  postgres:
```

Some things to keep when you adapt it:

- **Set `FEDDIT_CORE_PROCESS` in the environment** of every feddit-core service. You may also pass the role as the command (`worker`), but it must match the variable, or the container exits with code 64. The image's health check reads the variable to decide what to probe.
- **Give the worker a restart policy.** It serves no HTTP, so its health check cannot probe it: if it stops, only the restart policy brings it back.
- **Run migrate before web and worker** whenever the image changes. The `depends_on` conditions above do this on `docker compose up`.

## 4. Start it

:::caution[Draft]
These commands have not been run yet. The log lines and answers below are what the source says to expect, not output seen from this setup.
:::

```sh
docker compose up -d
docker compose logs migrate
```

On the first run, migrate prints `migrations applied` and then `local instance: example.social`. If it printed an error instead, fix it and run `docker compose up -d` again.

Check that web answers:

```sh
curl http://127.0.0.1:3000/healthz
curl http://127.0.0.1:3000/readyz
```

The first prints `ok`, the second `ready` once the database answers. Check the worker's log for `worker: running outbox consumers`:

```sh
docker compose logs worker
```

## 5. Put it behind the reverse proxy

Point your reverse proxy at `127.0.0.1:3000` for your domain, with TLS. See [Reverse proxy and trusted proxy](/self-hosting/reverse-proxy/) for what the proxy must pass through.

## 6. Create the first admin

The instance has no accounts yet. Follow [First admin](/self-hosting/first-admin/) to create one, then turn on two-factor.

## Next steps

1. [Create the first admin](/self-hosting/first-admin/) and turn on two-factor.
2. Check the [federation endpoints](/self-hosting/health-checks/) from outside.
3. Review [site settings](/administering/site-settings/) and [registration](/administering/registration-and-invites/).
4. Set up [backups](/self-hosting/backups/).
5. When you want image uploads, set up [object storage](/self-hosting/object-storage/) and [image scanning](/self-hosting/image-scanning/).
