# Adding an API operation

Rules for `/api/v1` operations. The shared files (`dispatch.ts`, `operation.ts`, `problem.ts`, `budget.ts`, `list.ts`, `openapi.ts`) already give an operation everything it needs; an operation never edits them.

## Files

- One operation per file directly in `operations/` (no subfolders), exporting `operation = defineOperation({...})`. `pnpm gen` registers it; there is no list to edit.
- A path with a literal segment wins over a parameter (`/posts/search` before `/posts/{id}`).
- Name the file after the method and resource: `get-post.ts`, `create-comment.ts`, `list-community-posts.ts`. Files starting with `_` and `*.test.ts` are not registered, so helpers and tests may sit beside it.
- Shapes go in `@feddit-core/schema/api/<area>.ts`, built from `wire.ts` and `refs.ts` (`Timestamp`, `Handle`, `PersonRef`, `CommunityRef`).

## Scope and caller

- `scope` is required: the one scope the token must carry, `'any'` for any valid token, `'none'` for no token.
- An `admin:*` operation runs only for a caller who is an admin at that moment (an admin with two-factor, on an elevated token); anyone else is refused 403 `auth.admin_required` before the operation's input checks and handler.
- Call core with `caller.principal`. Its `siteRole` is `'admin'` on an `admin:*` operation; on every other scope the caller is a plain user, even with an elevated admin's token. `caller.grantedRole` is the token's own role, for reporting only.
- Never re-check authority in the handler: core decides roles, bans and visibility.
- A read operation builds its viewer only with `viewerOf` (`operations/_read-site.ts`), which always asks core for the member view. `moderatorViewerOf`, the moderator view, is only for `mod:read` operations.

## Before the handler

- The dispatcher (`dispatch.ts`) authenticates, spends the request budget, routes, checks the scope and the admin rule, takes one of the caller's places, and reads the whole body (5 s at most, else 408 `api.body_timeout`) before the handler gets a slot. Refusals never hold one.
- A bearer value not seen valid in the last 10 minutes is counted against its address (60 per 5 minutes) before it is looked up, and refused 429 without a lookup once that is spent; the count is given back when the token proves valid. Such lookups run 4 at once, at most 2 for one address, else 503 `api.busy`. A token seen valid skips both, and its authority is still read on every request.
- One account (all its tokens together), or one address without a valid token, has at most 2 requests between the start of the body read and the end of the handler. At most 16 bodies are read at once, site-wide. Handlers share 4 slots (16 more wait up to 2 s). Past any of these the answer is 503 `api.busy` with Retry-After. The request budget (300 per 5 minutes, 429 once spent) is per account too. Keep handlers short: a slot is held for exactly as long as the handler runs.
- The numbers are named at the top of `limits.ts` and `dispatch.ts`.

## Validators

- Plain data only: no morphs, pipes or narrowing predicates (`string.url` included). Every validator must export with `toJsonSchema`.
- Inputs reject unknown keys: `type({ '+': 'reject', ... })`.
- A request without a body is checked as `{}`, so an operation whose body fields are all optional needs nothing sent; one that declares no body refuses any body but `{}`.
- Path parameters are strings; query values arrive as strings and are converted only where the schema declares a number, integer or boolean.
- Timestamps out are `Timestamp` (`toISOString()`); ids are the existing UUIDs; people and communities are refs.

## Refusals

- Pass a core result through `unwrap(result)`, which returns the value or answers the refusal. Use `refuse(reason)` for a refusal of the handler's own.
- The status comes from the table in `problem.ts`. Pass `{ status }` only when that table cannot know what the code means here.
- Pass core's reason on unchanged. Something the caller may not see is core's `target.not_found` (404), never a 403 of the handler's own.
- Anything else a handler throws is a 500 that says nothing; never throw to refuse.

## Statuses

- 200 by default. Declare `status: 201` for a create (answer the created resource) and `status: 204` for an answer with no body (no `response` then; the handler returns nothing).

## Action budgets

- Before a write the website counts, call `await spendActionBudget(caller, scope)` (`budget.ts`) with the scope the form spends: `comment`, `report`, `link-preview` or `resolve`. It shares the form's per-account budget and refuses 429 with Retry-After.
- Never spend `community-create`: core spends it. Where a web module already counts a budget through a callback it takes (`-resolve.ts` `count`, `-submit.ts` `throttle`), do not also spend it. Never add a throttle scope.

## Lists

- Query: `type({ '+': 'reject', ...listQuery, ...ownFields })`, or `ListQuery` alone. Answer: `Page(Item)`.
- Read the page size with `pageLimit(query)` (default 25), fetch `limit + 1` rows, and answer `pageOf(rows, limit, cursorOf)`.
- Cursors are `encodeCursor(value)` of a small JSON value (the last row's sort key and id). Read one back with `decodeCursor(Shape, query.cursor)`; a bad one is a 422 on `query.cursor`.
- Every string a cursor carries to a query has a checked form (a UUID, a time with `positionOf` in `operations/_mod.ts`, a domain), never any string.

## Tests

- Test each operation with `callOperation(operation, { caller: tokenCaller([...]), params, query, body })` from `testing.ts`. It runs the dispatcher's path after authentication and fails when a success answer does not match the declared response shape exactly, extra keys included.
- `operations.test.ts` already checks that every operation exports its validators; keep it passing.
