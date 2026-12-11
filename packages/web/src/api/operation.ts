import type { TokenPrincipal } from '@feddit-core/core/identity/api-tokens';
import type { ApiScope } from '@feddit-core/schema/api/scopes';
import type { FieldError } from '@feddit-core/schema/api/wire';
import { type, type JsonSchema, type Type } from 'arktype';

// One API operation per file in api/operations/ (scripts/gen.ts registers them, so lanes add
// files without editing a shared list). `scope` is required: a scope the token must carry,
// 'any' for any valid token, or 'none' for the few operations that take no token. Validators come
// from @feddit-core/schema/api and are plain data, so each exports to JSON Schema (api/openapi.ts).

export type OperationScope = ApiScope | 'any' | 'none';
export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** The request's parts, as the dispatcher read them: path parameters and query values as strings, the body as parsed JSON. */
export type RawInput = { params: Record<string, string>; query: Record<string, string>; body: unknown };

/** What a part of the request was checked against, for the dispatcher and the OpenAPI document. */
export type InputPart = 'params' | 'query' | 'body';

type Context<C, P, Q, B> = {
  params: P;
  query: Q;
  body: B;
  /** The token's owner; null for an operation with scope 'none'. */
  caller: C;
  request: Request;
  /** Every registered operation (the OpenAPI document lists them). */
  operations: readonly ApiOperation[];
};

type Spec<S extends OperationScope, C, P, Q, B, R> = {
  method: ApiMethod;
  /** Under /api/v1, with `{name}` for a path parameter: '/posts/{id}'. */
  path: `/${string}`;
  scope: S;
  /** One line for the OpenAPI document. */
  summary: string;
  params?: Type<P>;
  query?: Type<Q>;
  body?: Type<B>;
  response: Type<R>;
  // Method syntax: the implementation of defineOperation takes every overload's handler.
  handle(context: Context<C, P, Q, B>): Promise<R>;
};

export type OperationSchemas = { [K in InputPart]?: JsonSchema } & { response: JsonSchema };

export type Checked = { ok: true; value: unknown } | { ok: false; errors: FieldError[] };

/** The registry's view of an operation: its types erased behind `run`, which validates the input before the handler sees it. */
export type ApiOperation = {
  method: ApiMethod;
  path: `/${string}`;
  scope: OperationScope;
  summary: string;
  /** Each validator as JSON Schema; throws for one that cannot export (api/operations.test.ts checks them all). */
  schemas: () => OperationSchemas;
  run: (
    input: RawInput,
    caller: TokenPrincipal | null,
    extra: { request: Request; operations: readonly ApiOperation[] },
  ) => Promise<Checked>;
};

/**
 * Field errors from the error's path and what was expected. ArkType's own message is not used:
 * it repeats the value that was sent.
 */
function fieldErrors(part: InputPart, errors: type.errors): FieldError[] {
  return errors.map((error) => ({ path: [part, ...error.path.map(String)].join('.'), message: `must be ${error.expected}` }));
}

/**
 * Query values arrive as strings; one whose key the query's schema declares a number, an integer
 * or a boolean is converted first, so the validators stay plain data without morphs.
 */
function coerceQuery(schema: JsonSchema | undefined, query: Record<string, string>): Record<string, unknown> {
  const properties = schema && 'properties' in schema ? schema.properties : undefined;
  if (!properties) return query;
  const out: Record<string, unknown> = { ...query };
  for (const [key, value] of Object.entries(query)) {
    const declared = properties[key];
    const kind = declared && typeof declared === 'object' && 'type' in declared ? declared.type : undefined;
    if ((kind === 'integer' || kind === 'number') && /^-?\d+(\.\d+)?$/.test(value)) out[key] = Number(value);
    else if (kind === 'boolean' && (value === 'true' || value === 'false')) out[key] = value === 'true';
  }
  return out;
}

const check = (part: InputPart, validator: Type<unknown> | undefined, value: unknown): Checked => {
  // No validator: the operation takes none of this part, so anything sent is an unknown key.
  if (!validator) {
    const empty = value === undefined || (typeof value === 'object' && value !== null && Object.keys(value).length === 0);
    return empty ? { ok: true, value: {} } : { ok: false, errors: [{ path: part, message: 'must be empty' }] };
  }
  const out = validator(value);
  return out instanceof type.errors ? { ok: false, errors: fieldErrors(part, out) } : { ok: true, value: out };
};

export function defineOperation<P, Q, B, R>(spec: Spec<'none', null, P, Q, B, R>): ApiOperation;
export function defineOperation<P, Q, B, R>(spec: Spec<ApiScope | 'any', TokenPrincipal, P, Q, B, R>): ApiOperation;
export function defineOperation(spec: Spec<OperationScope, TokenPrincipal | null, unknown, unknown, unknown, unknown>): ApiOperation {
  let exported: OperationSchemas | undefined;
  const schemas = () => {
    if (exported) return exported;
    const out: OperationSchemas = { response: spec.response.toJsonSchema() };
    if (spec.params) out.params = spec.params.toJsonSchema();
    if (spec.query) out.query = spec.query.toJsonSchema();
    if (spec.body) out.body = spec.body.toJsonSchema();
    return (exported = out);
  };
  return {
    method: spec.method,
    path: spec.path,
    scope: spec.scope,
    summary: spec.summary,
    schemas,
    run: async (input, caller, { request, operations }) => {
      const coerced = coerceQuery(spec.query && schemas().query, input.query);
      const parts = [check('params', spec.params, input.params), check('query', spec.query, coerced), check('body', spec.body, input.body)];
      const errors = parts.flatMap((part) => (part.ok ? [] : part.errors));
      if (errors.length > 0) return { ok: false, errors };
      const [params, query, body] = parts.map((part) => (part.ok ? part.value : undefined));
      return { ok: true, value: await spec.handle({ params, query, body, caller, request, operations }) };
    },
  };
}
