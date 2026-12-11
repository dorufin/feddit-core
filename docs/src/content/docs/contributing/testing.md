---
title: Testing
description: How the unit, database and browser tests are organised and run.
sidebar:
  order: 2
---

feddit-core has two test suites: Vitest for unit and database tests, and Playwright for the browser suite, which runs against the production build. Both need your lane's environment loaded first (see [Development setup](/contributing/development-setup/#your-lane-a-database-and-a-port-of-your-own)).

## Unit and database tests

There is one Vitest configuration, `vitest.config.ts` at the repository root, with one project per package. No package has a test script of its own, so run every Vitest test from the root, the web app's included.

| Project         | Where the tests are                             | Database |
| --------------- | ----------------------------------------------- | -------- |
| `schema`        | `packages/schema/src/**/*.test.ts`              | no       |
| `core`          | `packages/core/src/**/*.test.ts`                | yes      |
| `federation`    | `packages/federation/src/**/*.test.ts`          | yes      |
| `ui`            | `packages/ui/src/**/*.test.{ts,tsx}`            | no       |
| `web`           | `packages/web/src/**/*.test.{ts,tsx}`           | no       |
| `repo`          | `tests/**/*.test.ts` and `scripts/**/*.test.ts` | no       |
| `tools`         | `tools/*/src/**/*.test.ts`                      | yes      |
| `tools-offline` | `tools/*/src/**/*.offline.test.ts`              | no       |

The whole suite:

```sh
pnpm test
```

That runs `pnpm gen` and then `vitest run`. The projects that use the database read `TEST_DATABASE_URL`, refuse to start without it, and drop and recreate that database from the migrations once per run. Their test files run one at a time against it.

### One file or one project

The generated registries are gitignored, so run `pnpm gen` once after a fresh clone or after adding a registered file. Then name the file, or the project, from the repository root:

```sh
pnpm exec vitest run packages/web/src/i18n/negotiate.test.ts
pnpm exec vitest run --project core
```

## The browser suite

The browser suite lives in `e2e/` and runs Chromium only. It tests the production build, so build first:

```sh
pnpm exec playwright install chromium   # once
pnpm build
pnpm e2e
```

Playwright starts the built server (`packages/web/.output/server/index.mjs`) on your lane's `PORT` against your lane's `DATABASE_URL`, with the component gallery on and uploads scanned against the local hash list only. Keep the Compose services running: the sign-in flows read their mail from Mailpit.

:::caution
Outside CI, Playwright reuses any server that already answers on your `PORT`. Stop `pnpm dev` before you run the suite, or it tests the development server instead of the build.
:::

`pnpm e2e` (`e2e/run.ts`) makes two Playwright runs in a row. The first runs every spec in parallel except the serial ones. The second runs the specs named `*.serial.spec.ts` one at a time: they save a site-wide setting, such as a switch or the site's details, that would change what a parallel spec sees. The serial run happens whether or not the first one failed.

Arguments go to both runs:

```sh
pnpm e2e e2e/saved/saved.spec.ts     # one spec file
pnpm e2e --project serial            # the serial specs alone
```

To test a server that is already running, such as the Docker image, set `BASE_URL`. Nothing is started then, and no database is needed:

```sh
BASE_URL=http://127.0.0.1:18300 pnpm e2e
```

Each run starts by emptying the sign-in throttle counters on your lane database, so repeated local runs are not refused for too many attempts.

### Seeded specs

Most specs that sign in or need content seed it themselves: they run a seed script from `packages/core/src/testing/` against your lane database before their tests. Those specs skip when `BASE_URL` is set, because there is no lane database to seed. A few others read content earlier specs seeded and skip on a database that has none.

A skipped spec proves nothing. When you change a page, run its specs with your lane environment loaded and no `BASE_URL`, and check in the list output that they passed rather than skipped.

### Accessibility and hydration

Specs check pages with axe, and every page must hydrate without warnings in both English and German. A page shows it has hydrated through a marker the specs wait for: a route's content calls `useRouteHydrated()`.

### In CI

CI splits the parallel specs across four runners (`E2E_SHARD`), and the last one also runs the serial specs. A final job checks that the four parts add up to the whole suite. You can run one part locally the same way:

```sh
E2E_SHARD=1/4 pnpm e2e
```

In CI a failed test is retried once. One that passes only on the retry does not fail the run, but it is listed as flaky in the job's log and summary. Locally there are no retries.

## Page payload budgets

The browser suite also measures what each page sends on its first visit with a cold cache: gzip -9 for text, fonts as sent, in kB of 1000 bytes. The checks are `e2e/payload/budget.spec.ts`, and `e2e/composer/payload.spec.ts` for the post composer signed in.

- **Script, per page, enforced.** The React, React DOM and Mux UI chunks a page loads; the app's own chunks are not counted. Each page's budget is stored in its entry in `e2e/payload/routes.ts` as `js: { budget, measured, on }`. A page over its budget fails. A new page cannot be added to `routes.ts` without one.
- **Fonts, enforced:** 270 kB.
- **The composer's editor chunk, enforced:** 200 kB when the composer opens.
- **Mux UI's stylesheet, report-only:** 65 kB. Going over prints a note and never fails.

When a page fails, the message names the page, its size, its budget and when the budget was set, and the log lists the page's chunks. Compare them with the same lines on `main` to find what grew.

Raise a budget only for growth you intend, in the same pull request, and say why in its description. Measure on a fresh build and a fresh lane database, three times, and keep each page's largest figure:

```sh
pnpm build
docker compose -f compose.yaml exec -T postgres dropdb -U feddit-core --force --if-exists feddit_core_g0
lane_env=$(sh scripts/lane.sh g0) && eval "$lane_env"
pnpm e2e e2e/payload e2e/composer/payload.spec.ts 2>&1 | grep '^payload '
```

The new budget is that figure times 1.05, rounded up to 0.1 kB. `PAYLOAD.md` at the repository root has the full rules and every page's measured size and budget.
