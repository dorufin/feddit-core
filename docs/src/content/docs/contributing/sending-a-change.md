---
title: Sending a change
description: Branches, sign-off, commit messages and what CI runs on a pull request.
sidebar:
  order: 6
---

Changes reach `main` through pull requests on GitHub. This page covers the branch, the commits, the checks to run first and what CI runs.

## Branch

Start from the latest `main`, on a branch named for what it does. Nothing checks the name; recent branches use a prefix such as `fix/` for a bug fix (`fix/reply-draft-lost`), `feat/` for a new feature and `chore/` for tooling and CI.

## Commits

Sign off every commit with `-s`. CI fails a pull request with a commit that is not signed off; [Licence and DCO](/introduction/licence-and-dco/#the-developer-certificate-of-origin) explains why and how to fix one.

Nothing checks the message either, but the history follows one style: the subject is one plain sentence in the imperative that says what changes for the person using it or reading the code, with a capital first letter, no type prefix and no full stop. For example:

```text
Keep the draft when a reply fails to send
Show a community's rules beside the composer
Explain an expired invite on the sign-up page
```

Use the body, when you need one, to say why.

## Before you open the pull request

Run the whole `pnpm lint` on every change, as CI does: `pnpm gen`, then the boundary rules, the UI guard, `oxlint --deny-warnings` and `prettier --check .`. Running only one of its parts can pass while CI fails. If Prettier is all that fails, `pnpm format` fixes it.

Beyond the lint, run the checks that cover what you changed rather than everything. For example:

| You changed                     | Run                                                                                                      |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| TypeScript code                 | `pnpm typecheck`                                                                                         |
| Code with tests beside it       | Its test file: `pnpm exec vitest run <file>` ([Testing](/contributing/testing/#one-file-or-one-project)) |
| A page                          | Its browser specs, against a fresh `pnpm build`, and its payload budget                                  |
| A table                         | `pnpm db:generate`, then `pnpm db:drift`                                                                 |
| An API operation (next release) | Its test file, and `packages/web/src/api/operations.test.ts`                                             |

`pnpm check` runs the build, typecheck, lint and the unit and database tests together, as CI's check job does.

A few things belong in the same pull request as the change that needs them:

- **A raised payload budget**, with the reason in the description ([Page payload budgets](/contributing/testing/#page-payload-budgets)).
- **A migration** generated from the changed tables.
- **A new dependency**, pinned to an exact version like every other, with the updated `pnpm-lock.yaml`.

## What CI runs

Every pull request, and every push to `main`, runs `.github/workflows/ci.yml`. A newer push to a pull request's branch cancels the run before it.

| Job        | What it checks                                                                                                                                                                                                                                                  |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| check      | `pnpm check` (build, typecheck, lint with the boundary rules, the UI guard, oxlint and Prettier, unit and database tests on PostgreSQL 17), no drift between the tables and the migrations, the migrations apply to a fresh database, and a bundle size summary |
| e2e        | The browser suite on four runners, each with its own database, mail catcher, object store and build: hydration in English and German, axe and the payload budgets                                                                                               |
| e2e shards | Every shard passed, and the shards' test counts add up to the whole suite                                                                                                                                                                                       |
| image      | The Docker image builds, migrates a database, starts and stops the worker, and serves `/healthz` and `/readyz` as a non-root user                                                                                                                               |
| DCO        | Every commit in the pull request is signed off (pull requests only)                                                                                                                                                                                             |

The federation lab does not run in CI. If your change touches federation, consider running it locally ([Federation lab](/contributing/federation-lab/)).
