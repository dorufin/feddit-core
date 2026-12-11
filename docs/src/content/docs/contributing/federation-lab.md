---
title: Federation lab
description: How to run feddit-core against other threadiverse servers locally.
sidebar:
  order: 5
---

The federation lab runs feddit-core against real Lemmy, PieFed and Mbin servers on your machine, and drives scenarios between them: following, posting, commenting, voting, moderation and deletion, across servers. It is how feddit-core's federation is tested end to end. `lab/README.md` and `INTEROP.md` at the repository root have the topology, the full scenario table and how each peer is configured.

The lab runs the production Docker image, built from the repository's `Dockerfile` with no lab switch, so what passes in the lab is what an instance runs. Alongside the three peers is a rogue peer that signs forged activities and serves misbehaving inboxes, to check that feddit-core's inbox refuses them.

## It stays on your machine

- Every service sits on one Docker network marked `internal`: no container has a route out to the internet.
- Every hostname is under `.lab.test`, and each peer's allowlist names only the lab's hosts.
- Caddy gives every host TLS from its own internal certificate authority.

The one exception is opt-in: `make ports` starts a small forwarder on a second network so Docker can publish ports on 127.0.0.1, and `make down` and `make reset` remove it.

## What you need

- Docker with 8 GB of memory or more. The lab uses about 6 GB.
- Time: a full run from nothing takes about 20 minutes.

The lab is one per machine: `make up` refuses to start while it is running from another checkout.

## Running it

From the `lab` folder:

```sh
make check         # everything: reset, up, seed, interop, interop-d1, cleanup
```

Or step by step:

```sh
make reset         # delete everything, including volumes, the lab's CA and the results
make up            # build feddit-core (and PieFed, once), start everything, wait until healthy
make seed          # the peers' admins, users and communities; feddit-core's accounts and a community
make interop       # the fast tier of scenarios
make interop-d1    # the delivery schedule, around a hard kill of the worker
make cleanup       # undo what the scenarios did, from their ledger
make interop-slow  # the Follow resend at 5 and 15 minutes (about 17 minutes)
make down          # stop the containers; the images stay
```

`make interop` takes `PEERS` and `ONLY` to narrow a run, for example `make interop PEERS=lemmy ONLY=Z1,P1`. Other targets are `make ps`, `make logs SERVICE=feddit-core-worker`, `make stats` and `make ports`. The seeded accounts and their lab password are listed in `lab/README.md`.

### Results

Results are written to `lab/data/results/`, which git ignores: `interop.json` for the fast tier, one `group-*.json` per scenario group, and `ledger.jsonl`, the cleanup ledger. Each scenario ends as one of:

- `pass` or `fail`.
- `n/a`: the peer cannot do the action at all.
- `known`: it failed exactly as a documented peer or product defect predicts. A `known` scenario that starts to pass is reported, so its entry can be removed.

CI does not run the lab. It does run the lab runner's unit tests as part of `pnpm test`: the result matcher, the cleanup ledger, the guards on the lab's configuration, and a check that every address on the lab network passes feddit-core's public-address check.

## The tools packages

`tools/` holds developer and test tooling that is not part of the product, one private workspace package per tool. `tools/README.md` has the rules:

- A tool may import any package, including `core`'s write pool and test helpers, and declares them as workspace dependencies. Nothing imports a tool (lint rule `nothing-imports-tools`).
- `pnpm typecheck` checks tools through the root `tsconfig.json`. Give a tool its own `tsconfig.json` and `typecheck` script only when it needs different compiler settings.
- Tests in `tools/<name>/src/**/*.test.ts` run in the `tools` Vitest project against your lane's test database. Tests named `*.offline.test.ts` run in the `tools-offline` project, with no database.

The two tools for interop work:

- **`tools/interop`** is the lab's runner: the scenarios against Lemmy, PieFed and Mbin, and the rogue peer. The lab runs it in its own container on the lab network.
- **`tools/fixture-import`** turns recorded traffic from real servers into test fixtures. `node tools/fixture-import/src/cli.ts build` rebuilds federation's wire fixtures and the fixture sets in `packages/core/src/fixtures/sets/`, which tests load with `loadFixtureSet(name)` from `@feddit-core/core/fixtures/load`. It refuses to write a fixture that would hold a secret.

## Fedify's part

feddit-core's ActivityPub code is its own: serving, signing, delivery and the inbox. Fedify appears only in tests, as an independent implementation that feddit-core's HTTP signatures are checked against: its verifier must accept what feddit-core signs, and feddit-core's verifier must accept what Fedify signs. No Fedify code runs in an instance.
