---
title: Architecture and boundaries
description: How the packages are split and which may import which.
sidebar:
  order: 3
---

feddit-core is a pnpm workspace of five packages, plus private tool packages and the browser tests. The rules on this page keep the packages apart and every write on one path. Each rule names the check that enforces it, and most of those checks run in `pnpm lint` or `pnpm test`, so CI fails when a rule is broken.

## The packages

| Package               | Licence       | What it holds                                                                                                       | May import from the workspace                                          |
| --------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `packages/schema`     | MIT           | ArkType contracts: entities, refusal reasons, the outbox event types, view models, site setting keys, API shapes    | nothing                                                                |
| `packages/core`       | AGPL-3.0-only | Database tables and migrations, transactions and the outbox, the background worker's loops, authorization, services | `schema`                                                               |
| `packages/federation` | AGPL-3.0-only | Everything ActivityPub: serving, signing, delivery, the inbox                                                       | `core`, `schema`                                                       |
| `packages/ui`         | MIT           | The component facade over Mux UI                                                                                    | `schema`                                                               |
| `packages/web`        | AGPL-3.0-only | The TanStack Start app, the `/api/v1` API and the worker process                                                    | `core`, `schema`, `ui`, and `federation` through its entry points only |
| `tools/*`             | AGPL-3.0-only | Developer and test tooling, one private package per tool                                                            | anything; nothing imports a tool                                       |
| `e2e/`                | AGPL-3.0-only | The Playwright browser suite                                                                                        | not a workspace package                                                |

Packages export their source through subpath wildcards, with no barrel files: import `@feddit-core/core/tx/tx`, not `@feddit-core/core`. In `@feddit-core/ui`, `.tsx` modules are imported without an extension (`@feddit-core/ui/components/button`) and `.ts` modules with it (`@feddit-core/ui/composer/use-hydrated.ts`).

## Boundary rules

dependency-cruiser enforces the import rules (`.dependency-cruiser.cjs`, run by `pnpm lint:boundaries`, part of `pnpm lint`). Every rule has a file that breaks it on purpose under a `__fixtures__` folder, and `tests/boundaries.test.ts` checks that each of those fails its rule, so a rule cannot quietly stop matching.

| Rule                                 | What it says                                                                                                                                                             |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `schema-is-a-leaf`                   | `schema` imports no other workspace package.                                                                                                                             |
| `ui-imports-schema-only`             | `ui` may import `schema` and Mux UI, nothing else from the workspace.                                                                                                    |
| `core-imports-schema-only`           | `core` may import `schema` only.                                                                                                                                         |
| `federation-imports-core-and-schema` | `federation` may import `core` and `schema` only.                                                                                                                        |
| `web-federation-entry-points`        | `web` reaches `federation` only through its HTTP entry (`http.ts`), the resolver entry (`resolve/web.ts`) and the generated consumer and job registries the worker runs. |
| `mux-only-in-ui`                     | Mux UI, React Aria and Lucide are imported only inside `packages/ui` (tools excepted).                                                                                   |
| `fedify-only-in-federation`          | `@fedify/*` is confined to `packages/federation`, where it is used only in tests (tools excepted).                                                                       |
| `web-no-database`                    | `web` reaches the database only through `core`'s services: never the Postgres driver, Drizzle, `core/db` or `core/tx`.                                                   |
| `driver-only-in-core-db`             | The Postgres driver is opened in `core/db` only.                                                                                                                         |
| `authz-brand`                        | Only `authorize()` issues grants, and only mutations verify them; everything else imports the grant type for types only.                                                 |
| `core-writer-access`                 | The write pool is for `core/db`, `core/tx`, `core/outbox`, `core/identity`, `core/lifecycle.ts` and test support.                                                        |
| `core-tx-access`                     | Raw transactions are for `core/tx`, `core/outbox`, federation's inbox and federation's delivery queue (and test support).                                                |
| `no-test-helpers-in-product`         | Product code imports no test code: `core/testing`, `core/fixtures`, `__fixtures__`, test files or tools.                                                                 |
| `no-guarded-reexports`               | The write pool, the grant brand and the test helpers are never re-exported.                                                                                              |
| `nothing-imports-tools`              | Nothing imports from `tools/`.                                                                                                                                           |
| `no-circular`                        | No runtime import cycles. Type-only cycles are fine.                                                                                                                     |
| `not-to-unresolvable`                | Every import resolves.                                                                                                                                                   |

### What the import rules cannot see

dependency-cruiser follows static imports only. `tests/source-guards.ts` (run by `tests/source-guards.test.ts`, part of `pnpm test`) checks the rest in every product source file under `packages/*/src`:

- No module loading the lint cannot follow: no computed `import()`, no `require` or `createRequire`, no `getBuiltinModule`, no `eval`, `Function` or `vm`, and no reaching for the `Function` constructor by another name.
- No CommonJS exports.
- What is imported at runtime from the grant issuer (`authz/brand.ts`, `authz/authorize.ts`) or the write pool (`db/write.ts`, `db/pools.ts`) may only be called, never exported, re-exported, stored or passed on. Type-only imports are free.

## The write path

Every write a person or a peer causes goes through a **mutation**, and every mutation writes its rows and its events in one transaction.

1. The caller asks `authorize(action, principal, subject)` whether the action is allowed. A policy per action (`packages/core/src/authz/actions/<area>.ts`) answers with an allow or a refusal reason, and an allow comes with a grant.
2. The caller passes the grant to the mutation, defined with `defineMutation({ action, emits, recheck, run })` in `packages/core/src/<area>/`. Its `run` takes the ids of what it changes from the grant's subject, never from its input, and checks its invariants inside the transaction.
3. In the same transaction, the mutation emits one or more outbox events, of the types it declared in `emits`.
4. The worker process runs the **consumers** registered for those event types (federation delivery, notifications and so on) and the scheduled **jobs**, outside any request.

The checks:

- Only `authorize()` mints a grant and only a mutation accepts one (`authz-brand`, and the source guards).
- Only the modules listed in `core-writer-access` hold the write pool, and only those in `core-tx-access` open a raw transaction. Everything else writes through a mutation.
- A mutation that emits an event type it did not declare throws. `packages/core/src/tx/mutations.test.ts` checks that every exported mutation names a registered action and at least one event type.
- An action a moderator, a ban or a lock can revoke must set `recheck`, so its policy runs again inside the transaction and a revocation that landed in between is honoured. `defineMutation` refuses to define such a mutation without it, in the type and at runtime, for the actions `requiresRecheck` in `packages/core/src/tx/mutation.ts` lists.
- The subject passed to `authorize()` must be plain data (objects, arrays, strings, numbers, booleans, `null`, `undefined`, bigints). It is copied and frozen before anything is awaited, and anything that cannot be frozen, a `Date` among them, throws a `SnapshotError`. Pass dates as ISO strings.

Two more rules have no automatic check, so reviews hold them:

- **No network calls inside a write transaction**, and keep transactions short.
- **Lock order.** Every policy and write body locks rows in one order, so two writers never wait on each other in a cycle: the acting actor's row first, then the community's actor row, then the post, then the comment. A row a write body later updates is read `FOR NO KEY UPDATE` (`forNoKeyUpdate`), and any other row it depends on `FOR SHARE` (`forShare`), both from `packages/core/src/authz/policy.ts`. The full rule is at the top of `packages/core/src/authz/state.ts`. `packages/core/src/tx/interleaving.test.ts` tests rechecks against revocations on two connections.

### Consumers and jobs

- A consumer is `packages/{core,federation}/src/<area>/consumer.ts`, exporting `consumer = defineConsumer({ name, events, emits, startAt, handle })`. It may emit follow-up events of the types it declares, or run a mutation inside its own transaction; both commit together with its position in the outbox. A consumer may not emit a type it consumes.
- A job is `packages/{core,federation}/src/<area>/job.ts`, exporting `job = defineJob({ name, everyMs, run })`. The worker runs each job outside any transaction, one run at a time. A job writes through mutations, or through a raw transaction where `core-tx-access` allows one, and must stay safe when two workers run it at once.
- Names are unique across every consumer and job. The worker refuses to start on a clash, and `tests/registries.test.ts` checks the registered lists.

## Outbound requests

Every request to a host a person or a peer chose (link previews, actor and document fetches, delivery, the media proxy) goes through `safeFetch` (`packages/core/src/net/fetch.ts`). It refuses addresses that are not public, and there is no switch to turn that off. A test that needs a local stub server uses `createSafeFetch` in a test file; `packages/core/src/net/fetch.test.ts` fails if product code imports `createSafeFetch`.

## Generated registries

Areas register their pieces by adding a file whose path matches a pattern, so no shared index file is ever edited. `pnpm gen` (`scripts/gen.ts`) writes the registries as `*.gen.ts` files, which are gitignored. `pnpm dev`, `pnpm build`, `pnpm test`, `pnpm typecheck`, `pnpm lint` and `pnpm openapi` run it first. Files whose name starts with `_` are helpers and are never registered.

| To add                         | Write a file at                                        | Exporting       |
| ------------------------------ | ------------------------------------------------------ | --------------- |
| Outbox event types             | `packages/schema/src/events/<area>.ts`                 | `events`        |
| Refusal reasons                | `packages/schema/src/refusals/<area>.ts`               | `refusals`      |
| Authorization policies         | `packages/core/src/authz/actions/<area>.ts`            | `policies`      |
| An outbox consumer             | `packages/{core,federation}/src/**/consumer.ts`        | `consumer`      |
| A job                          | `packages/{core,federation}/src/**/job.ts`             | `job`           |
| A feed predicate               | `packages/core/src/<area>/feed-predicate.ts`           | `feedPredicate` |
| An inbound ActivityPub handler | `packages/federation/src/inbound/handlers/<type>.ts`   | `handler`       |
| An API operation               | `packages/web/src/api/operations/<name>.ts`            | `operation`     |
| UI strings                     | `packages/web/src/i18n/<area>.json`, keyed by language | the JSON itself |

`pnpm gen` also writes the web app's route tree. A page is a route file under `packages/web/src/routes/`.

:::note
This arrives in the next release of feddit-core.
:::

An API operation is one file per method and path, named after them (`get-post.ts`, `create-comment.ts`), exporting `operation = defineOperation({...})`. Its request and response shapes go in `@feddit-core/schema/api/<area>.ts`. `packages/web/src/api/README.md` has the rules every operation follows: its scope, its refusals, the action budgets it spends and how to test it with `callOperation`. The [API](/api/getting-started/) section documents the API for its users.

## Tables and migrations

An area's tables live in `packages/core/src/<area>/tables.ts`. After changing one, `pnpm db:generate` writes the migration. CI fails if the table definitions and the migrations disagree (`pnpm db:drift`) or if the migrations do not apply to a fresh database.

## Where federation meets the web server

`packages/web/src/server.ts` hands federation requests to `@feddit-core/federation/http` before any page route matches. The ActivityPub endpoints are always federation's. `/`, `/actor`, `/u/<name>` and `/c/<name>` are federation's only when the request asks for ActivityPub JSON, and are the human page otherwise; every response on them carries `Vary: Accept`. The [Federation](/federation/endpoints/) section lists the endpoints.
