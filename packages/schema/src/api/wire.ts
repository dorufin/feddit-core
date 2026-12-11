import { type } from 'arktype';
import { ApiScope } from './scopes.ts';

// Shared shapes of the API's validators. Every validator is plain data (no morphs, pipes or
// narrowing predicates) so it exports with toJsonSchema; inputs reject unknown keys ('+': 'reject').
// string.url is a predicate and does not export; an address field needs a pattern of its own.

/** An instant as Date.toISOString writes it. A plain pattern, which client generators compile. */
export const Timestamp = type(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/).describe('an ISO 8601 UTC timestamp');

/** A person or community by `name@host`. */
export const Handle = type(/^[^@\s]+@[^@\s]+$/).describe('a handle, name@host');

export const SiteRole = type("'user' | 'admin'");

export const Scopes = ApiScope.array();

/** One field a request got wrong: where (`body.name`, `query.limit`) and what was expected. */
export const FieldError = type({ path: 'string', message: 'string' });
export type FieldError = typeof FieldError.infer;

/** An RFC 9457 problem; `code` is the reason code, `errors` only on a 422. */
export const Problem = type({
  type: 'string',
  title: 'string',
  status: 'number.integer',
  'detail?': 'string',
  code: 'string',
  'errors?': FieldError.array(),
});
export type Problem = typeof Problem.infer;
