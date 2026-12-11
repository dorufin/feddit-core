---
title: Requirements and architecture
description: What a feddit-core instance needs to run and how its processes fit together.
sidebar:
  order: 1
---

A feddit-core instance is one container image running in three roles, one Postgres database, and a few outside services. This page lists what you need before you install.

## What you need

- **A domain name** for the instance, such as `example.social`, served over HTTPS. It becomes part of every local account and post address. You cannot change it after the first start.
- **A host that runs Docker**, with Docker Compose or another way to run several containers.
- **Postgres 17.** The project develops and tests against Postgres 17. The first migration creates the `ltree` extension, so the database user must be allowed to create it (as the database owner can).
- **A reverse proxy** that terminates TLS and forwards to the web container. See [Reverse proxy and trusted proxy](/self-hosting/reverse-proxy/).
- **An SMTP server** for verification and password reset mail. See [Mail](/self-hosting/mail/).
- **An S3-compatible bucket**, only if you turn on image uploads. See [Object storage](/self-hosting/object-storage/).
- **An image scanning account**, only if you turn on image uploads. See [Image scanning](/self-hosting/image-scanning/).

You build the image yourself from the feddit-core repository. The project does not publish a prebuilt image. [Install with Docker](/self-hosting/install-with-docker/) shows how.

## One image, three roles

The image starts one of three processes, chosen by the `FEDDIT_CORE_PROCESS` environment variable:

| Role      | What it does                                                                                                                         | Network                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| `web`     | Serves the site, the forms, and every federation endpoint (actors, inboxes, WebFinger, NodeInfo). The default role.                  | Listens on port 3000           |
| `worker`  | Runs the background work: delivering activities to other servers, processing what arrived in the inbox, scheduled jobs and clean-up. | No port. Makes outbound calls  |
| `migrate` | Applies database migrations, then exits. On the first run it also creates the instance's own record from `PUBLIC_ORIGIN`.            | No port. Runs once per upgrade |

Run one `web` and one `worker`. A second worker is safe: workers never handle the same batch of work twice, but one is enough. One web process is the supported setup: it keeps some state in its own memory, such as the words typed into a refused form, the API's request limits and, from the release that includes it, the cap on signed-out page renders. A second web process runs, but it loses the form state between processes, and each process counts those limits on its own, so two processes allow twice as much.

## What talks to what

```
               internet
                  |
          reverse proxy (TLS)
                  |
                 web ---------+
                  |           |
   worker ---- Postgres       +--- SMTP server
     |                        +--- object storage (uploads)
     +--- other servers       +--- image scanning service
          (deliveries, fetches)
```

- **web** and **worker** both use Postgres. The worker gets its work from the database: web writes events, and the worker reads them.
- **web** sends mail, fetches link previews and remote images through its media proxy, and, when uploads are on, stores images in the bucket and asks the scanning service about them.
- **worker** delivers activities to other servers, fetches remote actors and posts, and runs the scanning backstop and purge jobs, so it needs the storage and scanning settings too once uploads are on.

## What must be reachable from the internet

For federation, other servers must reach these paths on your domain over HTTPS:

- `/.well-known/webfinger`, `/.well-known/nodeinfo`, `/nodeinfo/2.0` and `/nodeinfo/2.1`
- `/inbox` and each actor's own inbox (`POST`)
- Actor, post, comment and activity documents (`/`, `/u/<name>`, `/c/<name>`, `/ap/...`)

In practice, forward the whole domain to the web container. Do not put an access check, a login wall or a firewall rule in front of `POST /inbox`. [Health checks](/self-hosting/health-checks/) shows how to check that these answer.

Outbound, the worker and web must be able to reach other servers over HTTP and HTTPS. These requests only ever go to public addresses: feddit-core refuses to fetch from private or loopback addresses on behalf of a person or a peer. Your own SMTP server, bucket and scanning service are configuration, not chosen by users, so they may sit on a private network.

Keep Postgres and the web container's port 3000 off the public internet: only the reverse proxy should reach web.
