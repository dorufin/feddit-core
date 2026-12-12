---
title: Health checks
description: The health and readiness endpoints, the image's health check, and the federation endpoints to check from outside.
sidebar:
  order: 13
---

## Liveness and readiness

Web answers two plain-text endpoints, never cached:

| Path       | Answers                                                                                                             | Use it for                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `/healthz` | `200 ok` whenever the process serves requests. It does not touch the database.                                      | Liveness: restart web when it fails. A database outage never makes it fail. |
| `/readyz`  | `200 ready` when the database answers within 2 seconds, otherwise `503 database unavailable` with `Retry-After: 5`. | Readiness: send traffic only while it passes.                               |

A missing or invalid `DATABASE_URL` makes `/readyz` fail too, and logs `readiness: the database is not configured` once per process.

## The image's health check

The image has a Docker `HEALTHCHECK` (every 30 seconds, 5-second time-out, 3 retries, 20-second start period). It goes by `FEDDIT_CORE_PROCESS`:

- `web`: `GET /healthz` on `$PORT` must answer 200 within 4 seconds.
- `worker`: always healthy. The worker serves no HTTP; if it exits, the container stops and your restart policy brings it back.
- `migrate`: always healthy, since it runs once and exits.
- Anything else, or unset: unhealthy, so a misconfigured container is easy to spot.

If your platform runs its own health check, you can turn the image's off: `healthcheck: { disable: true }` in compose, or `--no-healthcheck` on `docker run`.

## Is the worker working?

The worker has no endpoint. Check its log:

- `worker: running outbox consumers` once it has started.
- `worker: crashed` followed by an error if it stopped on a failure.
- A warning naming a database transaction (process id, database, application, state) when a long-running transaction holds background work back for more than 30 seconds.

## Federation endpoints

Other servers find and talk to yours through these. Check them from a machine outside your network, with your own domain and an account that exists:

```sh
# NodeInfo: which software this is, and its usage figures
curl -s https://example.social/.well-known/nodeinfo
curl -s https://example.social/nodeinfo/2.1

# WebFinger: finding an account by its handle
curl -s 'https://example.social/.well-known/webfinger?resource=acct:alice@example.social'

# The instance actor and a person, as ActivityPub JSON
curl -s -H 'Accept: application/activity+json' https://example.social/
curl -s -H 'Accept: application/activity+json' https://example.social/u/alice
```

Each should answer `200` with JSON. NodeInfo names the software `feddit-core`. The actor documents come back as `application/activity+json`. Without that `Accept` header, `/` and `/u/alice` answer with the HTML page instead: that is expected.

The inbox (`/inbox`, and each actor's own) takes only signed `POST` requests from other servers, so it cannot be checked this way. Make sure nothing in front of web blocks or challenges `POST` requests to it.

These endpoints never answer `418` or a `500`: an unexpected failure, such as a database outage, answers `503` with `Retry-After`, which other servers retry later. A post or comment that was deleted answers `410` with a Tombstone, which is how other servers learn it is gone.

For the full list of endpoints and documents, see [Endpoints](/federation/endpoints/).
