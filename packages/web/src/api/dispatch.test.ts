import type { TokenPrincipal } from '@feddit-core/core/identity/api-tokens';
import type { ApiScope } from '@feddit-core/schema/api/scopes';
import { type } from 'arktype';
import { beforeEach, expect, test, vi } from 'vitest';
import { budgets, cap, resetLimits } from './limits.ts';
import { defineOperation, type ApiOperation } from './operation.ts';
import { refuse } from './problem.ts';
import { callOperation, tokenCaller } from './testing.ts';

// The dispatcher through the splat route's handler, with core stubbed: the api.enabled switch,
// the token lookup and the instance's host. Operations of the tests' own exercise input checks,
// scopes and the concurrency cap through handleApi.

const peer = vi.hoisted(() => ({ ip: '203.0.113.7' }));
vi.mock('@tanstack/react-start/server', async (original) => ({
  ...(await original<typeof import('@tanstack/react-start/server')>()),
  getRequestIP: () => peer.ip,
}));
const settings = vi.hoisted(() => ({ api: true }));
vi.mock('@feddit-core/core/settings/read', () => ({
  readSetting: async (key: string) =>
    ({ 'api.enabled': settings.api, 'site.name': '', 'site.description': 'A test instance.', 'registration.enabled': true })[key],
}));
vi.mock('@feddit-core/core/identity/handles', () => ({
  localHandles: async () => ({
    origin: 'https://feddit.test',
    host: 'feddit.test',
    handle: (name: string) => ({ name, handle: `${name}@feddit.test` }),
  }),
}));
const tokens = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('@feddit-core/core/identity/api-tokens', () => ({ principalFromToken: tokens.lookup }));

const { Route } = await import('../routes/api/$.ts');
const { handleApi } = await import('./dispatch.ts');
const { operation: siteOperation } = await import('./operations/site.ts');
const { operation: tokenOperation } = await import('./operations/token.ts');

const good = 'pblp_good';
const caller = (scopes: ApiScope[]): TokenPrincipal & { ok: true } => ({
  ok: true,
  principal: { kind: 'local', actorId: '019a0000-0000-7000-8000-0000000000a2', siteRole: 'user' },
  tokenId: '019a0000-0000-7000-8000-0000000000c1',
  userId: '019a0000-0000-7000-8000-0000000000a1',
  name: 'mira',
  token: { name: 'script', scopes, expiresAt: new Date('2027-03-01T00:00:00.000Z') },
});

beforeEach(() => {
  resetLimits();
  settings.api = true;
  peer.ip = '203.0.113.7';
  tokens.lookup
    .mockReset()
    .mockImplementation(async (token: string) => (token === good ? caller(['read']) : { ok: false, reason: 'auth.token_invalid' }));
});

type Handler = (context: { request: Request }) => Promise<Response>;
function call(path: string, init: RequestInit = {}): Promise<Response> {
  const handlers = Route.options.server?.handlers;
  const handler = typeof handlers === 'object' && handlers && 'ANY' in handlers ? handlers.ANY : undefined;
  if (typeof handler !== 'function') throw new Error('the API route has no ANY handler');
  return (handler as Handler)({ request: new Request(`https://feddit.test${path}`, init) });
}
const bearer = (token = good) => ({ headers: { authorization: `Bearer ${token}` } });
const code = async (response: Response) => [response.status, ((await response.json()) as { code?: string }).code];

test('off by default: every path answers 404 api.disabled, with the headers every response carries', async () => {
  settings.api = false;
  for (const path of ['/api/v1/site', '/api/v1/token', '/api/v1/nothing']) {
    const response = await call(path, bearer());
    expect(await code(response)).toEqual([404, 'api.disabled']);
    expect(response.headers.get('content-type')).toBe('application/problem+json');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('ratelimit-policy')).toBe('"address";q=60;w=300');
  }
  expect(tokens.lookup).not.toHaveBeenCalled();
});

test('the site summary takes no token and counts against the address', async () => {
  const response = await call('/api/v1/site');
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    name: 'feddit.test',
    description: 'A test instance.',
    host: 'feddit.test',
    software: { name: 'feddit-core', version: expect.any(String) },
    registration: { enabled: true, inviteRequired: true },
  });
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('ratelimit')).toMatch(/^"address";r=59;t=\d+$/);
});

test('the token operation: a valid token, a missing one, a bad one, and a cookie that is never read', async () => {
  const ok = await call('/api/v1/token', bearer());
  expect(ok.status).toBe(200);
  expect(await ok.json()).toEqual({
    name: 'script',
    scopes: ['read'],
    expiresAt: '2027-03-01T00:00:00.000Z',
    owner: { id: '019a0000-0000-7000-8000-0000000000a2', handle: 'mira@feddit.test', siteRole: 'user' },
  });
  expect(ok.headers.get('ratelimit-policy')).toBe('"token";q=300;w=300');

  const missing = await call('/api/v1/token', { headers: { cookie: 'better-auth.session_token=abc' } });
  expect(await code(missing)).toEqual([401, 'auth.required']);
  expect(missing.headers.get('www-authenticate')).toBe('Bearer');
  expect(tokens.lookup).toHaveBeenCalledTimes(1);

  const bad = await call('/api/v1/token', bearer('pblp_bad'));
  expect(await code(bad)).toEqual([401, 'auth.token_invalid']);
  expect(bad.headers.get('www-authenticate')).toBe('Bearer error="invalid_token"');
  expect(await code(await call('/api/v1/token', { headers: { authorization: 'Basic bWlyYTpwdw==' } }))).toEqual([
    401,
    'auth.token_invalid',
  ]);
  // The token never comes back in an answer.
  expect(await (await call('/api/v1/token', bearer('pblp_secret'))).text()).not.toContain('pblp_secret');
});

test('an unknown path is 404, a known path with another method 405 with Allow', async () => {
  expect(await code(await call('/api/v1/nothing'))).toEqual([404, 'api.not_found']);
  expect(await code(await call('/api/v2/site'))).toEqual([404, 'api.not_found']);
  const wrong = await call('/api/v1/site', { method: 'DELETE' });
  expect(await code(wrong)).toEqual([405, 'api.method_not_allowed']);
  expect(wrong.headers.get('allow')).toBe('GET');
});

test('a preflight is answered without counting, for any origin, without credentials', async () => {
  for (let i = 0; i < budgets.address.limit + 5; i += 1) {
    const preflight = await call('/api/v1/token', { method: 'OPTIONS', headers: { origin: 'https://app.example' } });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-headers')).toBe('Authorization, Content-Type');
    expect(preflight.headers.get('access-control-allow-credentials')).toBeNull();
  }
  expect((await call('/api/v1/site')).status).toBe(200);
});

test('the address budget runs out with Retry-After; a valid token from that address keeps its own', async () => {
  for (let i = 0; i < budgets.address.limit; i += 1) expect((await call('/api/v1/site')).status).toBe(200);
  const refused = await call('/api/v1/site');
  expect(await code(refused)).toEqual([429, 'rate.limited']);
  expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
  expect(refused.headers.get('ratelimit')).toMatch(/^"address";r=0;t=\d+$/);
  // Failed authentication counts against the address too, so it is refused now.
  expect(await code(await call('/api/v1/token', bearer('pblp_bad')))).toEqual([429, 'rate.limited']);
  expect((await call('/api/v1/token', bearer())).status).toBe(200);
  expect((await call('/api/v1/site', bearer())).status).toBe(200);
});

test('a token budget runs out on its own', async () => {
  for (let i = 0; i < budgets.token.limit; i += 1) await call('/api/v1/token', bearer());
  expect(await code(await call('/api/v1/token', bearer()))).toEqual([429, 'rate.limited']);
  peer.ip = '198.51.100.9';
  expect(await code(await call('/api/v1/token', bearer()))).toEqual([429, 'rate.limited']);
  expect((await call('/api/v1/site')).status).toBe(200);
});

const echo = defineOperation({
  method: 'POST',
  path: '/echo/{id}',
  scope: 'posts:write',
  summary: 'Echo.',
  params: type({ '+': 'reject', id: 'string.uuid' }),
  query: type({ '+': 'reject', 'limit?': '1 <= number.integer <= 50' }),
  body: type({ '+': 'reject', name: '0 < string <= 10' }),
  response: type({ id: 'string', 'limit?': 'number', name: 'string' }),
  handle: async ({ params, query, body }) => ({ id: params.id, ...query, name: body.name }),
});
const id = '019a0000-0000-7000-8000-0000000000e1';
const post = (path: string, body: string, headers: Record<string, string> = {}) =>
  handleApi(
    new Request(`https://feddit.test/api/v1${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${good}`, 'content-type': 'application/json', ...headers },
      body,
    }),
    [echo],
  );

test('a literal path segment wins over a parameter, whatever the registry order', async () => {
  const search = defineOperation({
    method: 'GET',
    path: '/posts/search',
    scope: 'any',
    summary: 'x',
    response: type({ path: 'string' }),
    handle: async () => ({ path: 'search' }),
  });
  const byId = defineOperation({
    method: 'GET',
    path: '/posts/{id}',
    scope: 'any',
    summary: 'x',
    params: type({ '+': 'reject', id: 'string' }),
    response: type({ path: 'string' }),
    handle: async ({ params }) => ({ path: params.id }),
  });
  const get = async (path: string, operations: ApiOperation[]) =>
    (await handleApi(new Request(`https://feddit.test/api/v1${path}`, bearer()), operations)).json();
  for (const operations of [
    [byId, search],
    [search, byId],
  ]) {
    expect(await get('/posts/search', operations)).toEqual({ path: 'search' });
    expect(await get('/posts/abc', operations)).toEqual({ path: 'abc' });
  }
});

test('a scope the token lacks is 403', async () => {
  expect(await code(await post(`/echo/${id}`, '{"name":"x"}'))).toEqual([403, 'api.scope_missing']);
});

test('input is checked: 422 names each field without echoing it, unknown keys refused, query numbers converted', async () => {
  tokens.lookup.mockResolvedValue(caller(['posts:write']));
  const ok = await post(`/echo/${id}?limit=20`, '{"name":"mira"}');
  expect(await ok.json()).toEqual({ id, limit: 20, name: 'mira' });

  const refused = await post('/echo/not-a-uuid?limit=99&extra=1', '{"name":"far too long a name","admin":true}');
  const body = (await refused.json()) as { status: number; code: string; errors: { path: string; message: string }[] };
  expect([body.status, body.code]).toEqual([422, 'form.invalid']);
  expect(body.errors.map((error) => error.path).sort()).toEqual(['body.admin', 'body.name', 'params.id', 'query.extra', 'query.limit']);
  expect(JSON.stringify(body)).not.toContain('far too long');
});

test('a missing body is an empty one: optional fields need none sent, required ones are named', async () => {
  tokens.lookup.mockResolvedValue(caller(['posts:write']));
  const optional = defineOperation({
    method: 'DELETE',
    path: '/things/{id}',
    scope: 'posts:write',
    status: 204,
    summary: 'Gone.',
    params: type({ '+': 'reject', id: 'string' }),
    body: type({ '+': 'reject', 'reason?': 'string' }),
    handle: async () => {},
  });
  const send = (method: string, path: string, operations: ApiOperation[], body?: string) =>
    handleApi(
      new Request(`https://feddit.test/api/v1${path}`, {
        method,
        headers: { authorization: `Bearer ${good}`, ...(body !== undefined && { 'content-type': 'application/json' }) },
        ...(body !== undefined && { body }),
      }),
      operations,
    );
  expect((await send('DELETE', '/things/a', [optional])).status).toBe(204);
  expect((await send('DELETE', '/things/a', [optional], '{"reason":"x"}')).status).toBe(204);
  const required = await send('POST', `/echo/${id}`, [echo]);
  expect(await required.json()).toMatchObject({ status: 422, errors: [{ path: 'body.name' }] });
  // An operation that takes no body still refuses one.
  const none = defineOperation({
    method: 'POST',
    path: '/bare',
    scope: 'posts:write',
    status: 204,
    summary: 'Bare.',
    handle: async () => {},
  });
  expect((await send('POST', '/bare', [none])).status).toBe(204);
  expect(await code(await send('POST', '/bare', [none], '{"x":1}'))).toEqual([422, 'form.invalid']);
  expect(await code(await send('POST', '/bare', [none], 'null'))).toEqual([422, 'form.invalid']);
});

test('the body is JSON of at most 256 KiB, whatever Content-Length says', async () => {
  tokens.lookup.mockResolvedValue(caller(['posts:write']));
  expect(await code(await post(`/echo/${id}`, 'name=x', { 'content-type': 'application/x-www-form-urlencoded' }))).toEqual([
    415,
    'api.unsupported_media_type',
  ]);
  expect(await code(await post(`/echo/${id}`, '{"name":'))).toEqual([400, 'api.malformed_json']);
  const huge = JSON.stringify({ name: 'x'.repeat(256 * 1024) });
  expect(await code(await post(`/echo/${id}`, huge))).toEqual([413, 'api.body_too_large']);
  expect(await code(await post(`/echo/${id}`, huge, { 'content-length': '12' }))).toEqual([413, 'api.body_too_large']);
});

test('the concurrency cap: past the running and the queued, a 503 with Retry-After; slots come back', async () => {
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  const slow = defineOperation({
    method: 'GET',
    path: '/slow',
    scope: 'any',
    summary: 'Slow.',
    response: type({ done: 'boolean' }),
    handle: async () => {
      await gate;
      return { done: true };
    },
  });
  const get = () => handleApi(new Request('https://feddit.test/api/v1/slow', bearer()), [slow]);
  const held = Array.from({ length: cap.running + cap.queued }, get);
  const busy = await get();
  expect(await code(busy)).toEqual([503, 'api.busy']);
  expect(busy.headers.get('retry-after')).toBe('2');
  expect(busy.headers.get('cache-control')).toBe('private, no-store');
  open();
  expect((await Promise.all(held)).map((response) => response.status)).toEqual(held.map(() => 200));
  expect((await get()).status).toBe(200);
});

test('an operation that throws is a 500 that says nothing of it', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const broken = defineOperation({
    method: 'GET',
    path: '/broken',
    scope: 'none',
    summary: 'Broken.',
    response: type({}),
    handle: async () => {
      throw new Error(`token ${good} leaked`);
    },
  });
  const response = await handleApi(new Request('https://feddit.test/api/v1/broken', bearer()), [broken]);
  expect(await code(response)).toEqual([500, 'api.internal']);
  expect(error.mock.calls.flat().join(' ')).not.toContain(good);
  error.mockRestore();
});

test('the registered operations answer exactly their declared response shapes', async () => {
  expect((await callOperation(siteOperation)).status).toBe(200);
  expect((await callOperation(tokenOperation, { caller: tokenCaller(['read']) })).status).toBe(200);
});

test("an elevated admin's token: admin on an admin:* operation, a plain user elsewhere; GET /token reports admin", async () => {
  const admin = { ok: true as const, ...tokenCaller(['read', 'admin:read'], 'admin') };
  tokens.lookup.mockResolvedValue(admin);
  const roleAt = (scope: 'read' | 'admin:read') =>
    defineOperation({
      method: 'GET',
      path: `/role/${scope.replace(':', '-')}`,
      scope,
      summary: 'Role.',
      response: type({ siteRole: "'user' | 'admin'" }),
      handle: async ({ caller }) => ({ siteRole: caller.principal.siteRole }),
    });
  const operations = [roleAt('read'), roleAt('admin:read'), tokenOperation];
  const get = async (path: string) => (await handleApi(new Request(`https://feddit.test/api/v1${path}`, bearer()), operations)).json();
  expect(await get('/role/admin-read')).toEqual({ siteRole: 'admin' });
  expect(await get('/role/read')).toEqual({ siteRole: 'user' });
  expect(await get('/token')).toMatchObject({ owner: { siteRole: 'admin' } });
});

test('an admin:* operation refuses a demoted owner and a token that is not elevated, before its handler', async () => {
  // Core gives both a plain user's principal whatever scopes the token carries (api-tokens.test.ts).
  const handle = vi.fn(async () => ({}));
  const adminRead = defineOperation({
    method: 'POST',
    path: '/admin/thing',
    scope: 'admin:read',
    summary: 'Admin.',
    body: type({ '+': 'reject', name: 'string' }),
    response: type({}),
    handle,
  });
  const post = () =>
    handleApi(
      new Request('https://feddit.test/api/v1/admin/thing', {
        method: 'POST',
        headers: { authorization: `Bearer ${good}`, 'content-type': 'application/json' },
        body: '{"name":"x"}',
      }),
      [adminRead],
    );
  const demoted = { ok: true as const, ...tokenCaller(['admin:read'], 'user') };
  const notElevated = { ok: true as const, ...tokenCaller(['read', 'admin:read'], 'user') };
  for (const found of [demoted, notElevated]) {
    tokens.lookup.mockResolvedValueOnce(found);
    expect(await code(await post())).toEqual([403, 'auth.admin_required']);
  }
  expect(handle).not.toHaveBeenCalled();
  tokens.lookup.mockResolvedValueOnce({ ok: true as const, ...tokenCaller(['admin:read'], 'admin') });
  expect((await post()).status).toBe(200);
  expect(handle).toHaveBeenCalledTimes(1);
});

test("a handler's refusal leaves through the dispatcher with its status and its own Retry-After", async () => {
  const limited = defineOperation({
    method: 'GET',
    path: '/limited',
    scope: 'any',
    summary: 'Limited.',
    response: type({}),
    handle: async () => refuse('rate.limited', { headers: { 'retry-after': '600' } }),
  });
  const response = await handleApi(new Request('https://feddit.test/api/v1/limited', bearer()), [limited]);
  expect(await code(response)).toEqual([429, 'rate.limited']);
  expect(response.headers.get('retry-after')).toBe('600');
  expect(response.headers.get('ratelimit-policy')).toBe('"token";q=300;w=300');
});
