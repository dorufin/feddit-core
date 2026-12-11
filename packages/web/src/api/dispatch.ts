import { principalFromToken, type TokenPrincipal } from '@feddit-core/core/identity/api-tokens';
import { addressKey } from '@feddit-core/core/identity/throttle';
import { errorLine } from '@feddit-core/core/error-line';
import { readSetting } from '@feddit-core/core/settings/read';
import { apiOperations } from '../registry/api-operations.gen.ts';
import { clientIp } from '../server/auth.ts';
import { acquireSlot, budgets, peek, spend, type BudgetState } from './limits.ts';
import { BASE } from './openapi.ts';
import { perform, type ApiOperation, type RawInput } from './operation.ts';
import { problem, type ApiCode } from './problem.ts';

// Every /api/v1 request (routes/api/$.ts). In order: a preflight is answered at once and
// counted against nothing; then a slot under the API's concurrency cap, held to the end; the
// api.enabled switch; the bearer token, which is looked up whenever its checksum holds, so a
// valid one is counted only against its own budget; the budget; the operation and its scope;
// the body (JSON, 256 KiB at most); then perform (operation.ts): the admin check, the input
// checks, the operation as its scope's caller, and its answer or refusal. Cookies are never read, so
// no request is made on a browser's ambient credentials. Every answer leaves through `finish`,
// which sets the headers each response carries. Tokens and the Authorization header never reach
// a log line or an answer.

export const BODY_LIMIT = 256 * 1024;
const withBody = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const cors = {
  'access-control-allow-origin': '*',
  'access-control-expose-headers': 'RateLimit, RateLimit-Policy, Retry-After, WWW-Authenticate',
};

/** The headers every API response carries; a 429 also says when to come back (an action budget's refusal names its own). */
function finish(response: Response, budget: BudgetState): Response {
  const { headers } = response;
  headers.set('cache-control', 'private, no-store');
  headers.set('x-content-type-options', 'nosniff');
  for (const [name, value] of Object.entries(cors)) headers.set(name, value);
  const { limit, windowSeconds } = budgets[budget.kind];
  headers.set('ratelimit-policy', `"${budget.kind}";q=${limit};w=${windowSeconds}`);
  headers.set('ratelimit', `"${budget.kind}";r=${budget.remaining};t=${budget.resetSeconds}`);
  if (response.status === 429 && !headers.has('retry-after')) headers.set('retry-after', String(budget.resetSeconds));
  return response;
}

/** The client's address as the budgets key it; a misconfigured proxy setting counts everyone as one. */
function addressOf(request: Request): string {
  try {
    const ip = clientIp(request);
    return ip ? addressKey(ip) : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** The bearer token, '' for an Authorization header of another kind, null without one. */
function bearerOf(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (header === null) return null;
  const match = /^Bearer[ ]+(\S+)[ ]*$/i.exec(header);
  return match?.[1] ?? '';
}

/** A path segment decoded; as sent when it is not valid percent-encoding (the input checks then refuse it). */
const decoded = (segment: string) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

type Route = { operation: ApiOperation; params: Record<string, string> } | { allow: string[] } | null;

const templates = new WeakMap<ApiOperation, RegExp>();
function pattern(operation: ApiOperation): RegExp {
  let compiled = templates.get(operation);
  if (!compiled) {
    const source = operation.path.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, '(?<$1>[^/]+)');
    compiled = new RegExp(`^${source}$`);
    templates.set(operation, compiled);
  }
  return compiled;
}

/**
 * The operation for the path below /api/v1 and the method; or the methods the path takes; or
 * null. Where two templates match, the one with fewer parameters wins, so /posts/search is
 * not taken as /posts/{id}.
 */
function route(operations: readonly ApiOperation[], path: string, method: string): Route {
  const allow: string[] = [];
  let found: { operation: ApiOperation; groups: Record<string, string> } | undefined;
  for (const operation of operations) {
    const match = pattern(operation).exec(path);
    if (!match) continue;
    if (operation.method !== method) {
      allow.push(operation.method);
      continue;
    }
    const groups = match.groups ?? {};
    if (!found || Object.keys(groups).length < Object.keys(found.groups).length) found = { operation, groups };
  }
  if (found) {
    const params = Object.fromEntries(Object.entries(found.groups).map(([key, value]) => [key, decoded(value)]));
    return { operation: found.operation, params };
  }
  return allow.length > 0 ? { allow } : null;
}

type Body = { ok: true; value: unknown } | { ok: false; code: ApiCode };

/** The JSON body, read up to the limit whatever Content-Length claims. */
async function readBody(request: Request): Promise<Body> {
  if (!withBody.has(request.method) || !request.body) return { ok: true, value: undefined };
  if (Number(request.headers.get('content-length') ?? 0) > BODY_LIMIT) return { ok: false, code: 'api.body_too_large' };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_LIMIT) {
      await reader.cancel();
      return { ok: false, code: 'api.body_too_large' };
    }
    chunks.push(value);
  }
  if (size === 0) return { ok: true, value: undefined };
  const kind = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (kind !== 'application/json') return { ok: false, code: 'api.unsupported_media_type' };
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(Buffer.concat(chunks))) };
  } catch {
    return { ok: false, code: 'api.malformed_json' };
  }
}

async function serve(request: Request, address: string, operations: readonly ApiOperation[]): Promise<Response> {
  if (!(await readSetting('api.enabled'))) return finish(problem('api.disabled'), peek('address', address));

  const bearer = bearerOf(request);
  let caller: TokenPrincipal | null = null;
  let budget: BudgetState;
  if (bearer === null) budget = spend('address', address);
  else {
    const found = await principalFromToken(bearer);
    if (found.ok) {
      caller = found;
      budget = spend('token', found.tokenId);
    } else {
      budget = spend('address', address);
      if (budget.allowed) {
        const challenge = found.reason.startsWith('auth.token_') ? 'Bearer error="invalid_token"' : 'Bearer';
        return finish(problem(found.reason, { status: 401, headers: { 'www-authenticate': challenge } }), budget);
      }
    }
  }
  if (!budget.allowed) return finish(problem('rate.limited'), budget);

  const url = new URL(request.url);
  const path = url.pathname.slice(BASE.length) || '/';
  const matched = url.pathname.startsWith(`${BASE}/`) ? route(operations, path, request.method) : null;
  if (!matched) return finish(problem('api.not_found'), budget);
  if ('allow' in matched) return finish(problem('api.method_not_allowed', { headers: { allow: matched.allow.join(', ') } }), budget);
  const { operation, params } = matched;

  if (operation.scope !== 'none') {
    if (!caller) return finish(problem('auth.required'), budget);
    if (operation.scope !== 'any' && !caller.token.scopes.includes(operation.scope)) return finish(problem('api.scope_missing'), budget);
  }

  const body = await readBody(request);
  if (!body.ok) return finish(problem(body.code), budget);
  // A repeated query key keeps its first value.
  const query: Record<string, string> = {};
  for (const [key, value] of url.searchParams) if (!(key in query)) query[key] = value;
  const input: RawInput = { params, query, body: body.value };

  try {
    return finish(await perform(operation, input, caller, { request, operations }), budget);
  } catch (error) {
    // The template, not the URL, and errorLine, which reads no message: neither can carry what the caller sent.
    console.error(`api: ${operation.method} ${operation.path} failed: ${errorLine(error)}`);
    return finish(problem('api.internal'), budget);
  }
}

/** Answers one API request. `operations` is the registry; tests pass their own. */
export async function handleApi(request: Request, operations: readonly ApiOperation[] = apiOperations): Promise<Response> {
  const address = addressOf(request);
  if (request.method === 'OPTIONS') {
    const preflight = new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
        'access-control-allow-headers': 'Authorization, Content-Type',
        'access-control-max-age': '86400',
      },
    });
    return finish(preflight, peek('address', address));
  }
  const release = await acquireSlot();
  if (!release) {
    const busy = problem('api.busy', { headers: { 'retry-after': '2' } });
    return finish(busy, peek('address', address));
  }
  try {
    return await serve(request, address, operations);
  } catch (error) {
    console.error(`api: ${request.method} request failed: ${errorLine(error)}`);
    return finish(problem('api.internal'), peek('address', address));
  } finally {
    release();
  }
}
