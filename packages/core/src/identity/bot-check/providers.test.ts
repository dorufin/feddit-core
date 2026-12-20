import { afterEach, describe, expect, test } from 'vitest';
import { hcaptcha, HCAPTCHA_TEST_TOKENS } from './hcaptcha.ts';
import { setBotCheckFetch, type VerifyRequest } from './provider.ts';
import { recaptcha } from './recaptcha.ts';
import { turnstile, TURNSTILE_TEST_TOKEN } from './turnstile.ts';

// Each provider's verify against answers shaped as its docs record them. Every call goes to a stub:
// no test reaches a provider.

type Call = { url: string; contentType: string | null; body: string };
let calls: Call[] = [];

/** Answers every provider call with `status` and `body` (an object as JSON, a string as it is), recording the request. */
function answer(status: number, body: unknown) {
  calls = [];
  setBotCheckFetch(async (input, init) => {
    calls.push({ url: String(input), contentType: new Headers(init?.headers).get('content-type'), body: String(init?.body) });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  });
}
/** Every call fails as a network error or timeout would. */
function noAnswer(name: 'TimeoutError' | 'TypeError') {
  calls = [];
  setBotCheckFetch(async (input) => {
    calls.push({ url: String(input), contentType: null, body: '' });
    throw Object.assign(new Error('no answer'), { name });
  });
}
afterEach(() => setBotCheckFetch(undefined));

const request: VerifyRequest = {
  token: 'token-1',
  ip: '203.0.113.9',
  userAgent: 'Test/1',
  hostname: 'a.feddit-core.test',
  action: 'signup',
};
const sent = () => new URLSearchParams(calls[0]?.body);

describe('Cloudflare Turnstile', () => {
  const keys = { siteKey: '0x4AAAAAAAsite', secret: '0x4AAAAAAAsecret' };

  test('a pass names this hostname and the sign-up action; the request carries the address and an idempotency key', async () => {
    answer(200, {
      success: true,
      hostname: 'a.feddit-core.test',
      action: 'signup',
      challenge_ts: '2026-12-19T00:00:00Z',
      'error-codes': [],
    });
    expect(await turnstile.verify(request, keys)).toEqual({ ok: true });
    expect(calls[0]?.url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(Object.fromEntries(sent())).toMatchObject({ secret: keys.secret, response: 'token-1', remoteip: '203.0.113.9' });
    expect(sent().get('idempotency_key')).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('a token made elsewhere or for another action fails', async () => {
    answer(200, { success: true, hostname: 'other.example', action: 'signup' });
    expect(await turnstile.verify(request, keys)).toMatchObject({ ok: false, reason: 'failed' });
    answer(200, { success: true, hostname: 'a.feddit-core.test', action: 'login' });
    expect(await turnstile.verify(request, keys)).toMatchObject({ ok: false, reason: 'failed' });
  });

  test('a refused token fails; a refusal about the keys, or an internal error, is unreachable', async () => {
    answer(200, { success: false, 'error-codes': ['timeout-or-duplicate'] });
    expect(await turnstile.verify(request, keys)).toMatchObject({ ok: false, reason: 'failed' });
    answer(200, { success: false, 'error-codes': ['invalid-input-secret'] });
    expect(await turnstile.verify(request, keys)).toMatchObject({ ok: false, reason: 'unreachable' });
    answer(200, { success: false, 'error-codes': ['internal-error'] });
    expect(await turnstile.verify(request, keys)).toMatchObject({ ok: false, reason: 'unreachable' });
  });

  test('a timeout, a network error, a 5xx or a body that is not an answer is unreachable', async () => {
    noAnswer('TimeoutError');
    expect(await turnstile.verify(request, keys)).toEqual({ ok: false, reason: 'unreachable', detail: 'TimeoutError' });
    noAnswer('TypeError');
    expect(await turnstile.verify(request, keys)).toMatchObject({ ok: false, reason: 'unreachable' });
    answer(503, 'Service Unavailable');
    expect(await turnstile.verify(request, keys)).toMatchObject({ ok: false, reason: 'unreachable' });
    answer(200, '<html>');
    expect(await turnstile.verify(request, keys)).toMatchObject({ ok: false, reason: 'unreachable' });
    answer(200, { ok: 'yes' });
    expect(await turnstile.verify(request, keys)).toMatchObject({ ok: false, reason: 'unreachable' });
  });

  test("Cloudflare's test secrets answer as documented without a call, hostname and action unchecked", async () => {
    answer(500, 'not called');
    const test = (secret: string, token: string) =>
      turnstile.verify({ ...request, token }, { siteKey: '1x00000000000000000000AA', secret });
    expect(await test('1x0000000000000000000000000000000AA', TURNSTILE_TEST_TOKEN)).toEqual({ ok: true });
    expect(await test('1x0000000000000000000000000000000AA', 'a-real-token')).toMatchObject({ ok: false, reason: 'failed' });
    expect(await test('2x0000000000000000000000000000000AA', TURNSTILE_TEST_TOKEN)).toMatchObject({ ok: false, reason: 'failed' });
    expect(await test('3x0000000000000000000000000000000AA', TURNSTILE_TEST_TOKEN)).toMatchObject({ ok: false, reason: 'failed' });
    expect(calls).toEqual([]);
  });
});

describe('hCaptcha', () => {
  const keys = { siteKey: '10000000-site-key', secret: '0xsecret' };

  test('the request is a form with the site key; a pass is trusted without its hostname', async () => {
    answer(200, { success: true, challenge_ts: '2026-12-19T00:00:00Z', hostname: 'not-provided', credit: false });
    expect(await hcaptcha.verify(request, keys)).toEqual({ ok: true });
    expect(calls[0]).toMatchObject({ url: 'https://api.hcaptcha.com/siteverify', contentType: 'application/x-www-form-urlencoded' });
    expect(Object.fromEntries(sent())).toEqual({
      secret: keys.secret,
      response: 'token-1',
      sitekey: keys.siteKey,
      remoteip: '203.0.113.9',
    });
  });

  test('a used or invalid token fails; a mismatched key pair is unreachable; so is a 5xx', async () => {
    answer(200, { success: false, 'error-codes': ['already-seen-response'] });
    expect(await hcaptcha.verify(request, keys)).toMatchObject({ ok: false, reason: 'failed' });
    answer(200, { success: false, 'error-codes': ['sitekey-secret-mismatch'] });
    expect(await hcaptcha.verify(request, keys)).toMatchObject({ ok: false, reason: 'unreachable' });
    answer(502, '');
    expect(await hcaptcha.verify(request, keys)).toMatchObject({ ok: false, reason: 'unreachable' });
  });

  test("hCaptcha's test secret passes only its fixed tokens, without a call", async () => {
    answer(500, 'not called');
    const secret = '0x0000000000000000000000000000000000000000';
    expect(await hcaptcha.verify({ ...request, token: HCAPTCHA_TEST_TOKENS[0] ?? '' }, { ...keys, secret })).toEqual({ ok: true });
    expect(await hcaptcha.verify({ ...request, token: 'FAKE-TOKEN' }, { ...keys, secret })).toMatchObject({ ok: false, reason: 'failed' });
    expect(calls).toEqual([]);
  });
});

describe('Google reCAPTCHA, siteverify', () => {
  const v3 = { route: 'siteverify', version: 'v3', siteKey: '6Lsite', secret: '6Lsecret' };

  test('v3 passes at or above the threshold (0.5 unless set) for the sign-up action on this hostname', async () => {
    answer(200, { success: true, score: 0.7, action: 'signup', hostname: 'a.feddit-core.test', challenge_ts: '2026-12-19T00:00:00Z' });
    expect(await recaptcha.verify(request, v3)).toEqual({ ok: true });
    expect(calls[0]?.url).toBe('https://www.google.com/recaptcha/api/siteverify');
    expect(Object.fromEntries(sent())).toEqual({ secret: v3.secret, response: 'token-1', remoteip: '203.0.113.9' });
    expect(await recaptcha.verify(request, { ...v3, threshold: '0.9' })).toMatchObject({ ok: false, reason: 'failed' });
  });

  test('v3 fails under the threshold, for another action or another hostname', async () => {
    answer(200, { success: true, score: 0.3, action: 'signup', hostname: 'a.feddit-core.test' });
    expect(await recaptcha.verify(request, v3)).toMatchObject({ ok: false, reason: 'failed' });
    answer(200, { success: true, score: 0.9, action: 'login', hostname: 'a.feddit-core.test' });
    expect(await recaptcha.verify(request, v3)).toMatchObject({ ok: false, reason: 'failed' });
    answer(200, { success: true, score: 0.9, action: 'signup', hostname: 'other.example' });
    expect(await recaptcha.verify(request, v3)).toMatchObject({ ok: false, reason: 'failed' });
  });

  test('v2 has no score or action: a pass on this hostname is enough', async () => {
    answer(200, { success: true, hostname: 'a.feddit-core.test', challenge_ts: '2026-12-19T00:00:00Z' });
    expect(await recaptcha.verify(request, { ...v3, version: 'v2' })).toEqual({ ok: true });
  });

  test('over the free quota siteverify passes every token unchecked: that pass is unreachable, so it fails closed', async () => {
    // As Google's quota page describes it: HTTP 200, success, a fixed 0.9 and "Over free quota.".
    answer(200, { success: true, score: 0.9, action: 'signup', hostname: 'a.feddit-core.test', 'error-codes': ['Over free quota.'] });
    expect(await recaptcha.verify(request, v3)).toEqual({
      ok: false,
      reason: 'unreachable',
      detail: expect.stringContaining('free quota'),
    });
  });

  test("Google's v2 test secret passes without a call", async () => {
    answer(500, 'not called');
    expect(await recaptcha.verify(request, { ...v3, version: 'v2', secret: '6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe' })).toEqual({
      ok: true,
    });
    expect(calls).toEqual([]);
  });
});

describe('Google reCAPTCHA, assessment', () => {
  const keys = { route: 'assessment', version: 'v3', siteKey: '6Lsite', projectId: 'feddit-core-test', apiKey: 'AIza-test-key' };
  const assessment = (tokenProperties: object, score?: number) => ({
    name: 'projects/1/assessments/abc',
    tokenProperties: { createTime: '2026-12-19T00:00:00Z', ...tokenProperties },
    riskAnalysis: score === undefined ? {} : { score, reasons: [] },
  });

  test('the event names the token, site key, action and visitor; a valid v3 token above the threshold passes', async () => {
    answer(200, assessment({ valid: true, hostname: 'a.feddit-core.test', action: 'signup' }, 0.9));
    expect(await recaptcha.verify(request, keys)).toEqual({ ok: true });
    expect(calls[0]?.url).toBe('https://recaptchaenterprise.googleapis.com/v1/projects/feddit-core-test/assessments?key=AIza-test-key');
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({
      event: { token: 'token-1', siteKey: '6Lsite', expectedAction: 'signup', userIpAddress: '203.0.113.9', userAgent: 'Test/1' },
    });
  });

  test('an invalid token, a low score or another action fails', async () => {
    answer(200, assessment({ valid: false, invalidReason: 'EXPIRED' }));
    expect(await recaptcha.verify(request, keys)).toMatchObject({ ok: false, reason: 'failed' });
    answer(200, assessment({ valid: true, hostname: 'a.feddit-core.test', action: 'signup' }, 0.1));
    expect(await recaptcha.verify(request, keys)).toMatchObject({ ok: false, reason: 'failed' });
    answer(200, assessment({ valid: true, hostname: 'a.feddit-core.test', action: 'login' }, 0.9));
    expect(await recaptcha.verify(request, keys)).toMatchObject({ ok: false, reason: 'failed' });
  });

  test('over quota (429) or any other refusal of the call is unreachable: it fails closed', async () => {
    answer(429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } });
    expect(await recaptcha.verify(request, keys)).toEqual({ ok: false, reason: 'unreachable', detail: 'http 429' });
    answer(403, { error: { code: 403, status: 'PERMISSION_DENIED' } });
    expect(await recaptcha.verify(request, keys)).toMatchObject({ ok: false, reason: 'unreachable' });
  });
});

test('each provider says which fields it needs, and reCAPTCHA by its route', () => {
  expect(turnstile.required({})).toEqual(['siteKey', 'secret']);
  expect(recaptcha.required({})).toEqual(['siteKey', 'secret']);
  expect(recaptcha.required({ route: 'assessment' })).toEqual(['siteKey', 'projectId', 'apiKey']);
  expect(recaptcha.shown({ version: 'v2' })).toEqual(['route', 'version', 'siteKey', 'secret']);
});

test('the page gets each provider in its "only when unsure" form, and never a secret', () => {
  expect(turnstile.client({ siteKey: 'k', secret: 's' })).toMatchObject({ mode: 'turnstile', siteKey: 'k', notice: null });
  expect(hcaptcha.client({ siteKey: 'k', secret: 's' })).toMatchObject({ mode: 'hcaptcha', notice: 'hcaptcha' });
  expect(recaptcha.client({ siteKey: 'k', secret: 's' })).toMatchObject({
    mode: 'recaptcha-v3',
    script: expect.stringContaining('/recaptcha/api.js?render=k&'),
    notice: 'recaptcha',
  });
  expect(recaptcha.client({ route: 'assessment', version: 'v2', siteKey: 'k' })).toMatchObject({
    mode: 'recaptcha-v2',
    enterprise: true,
    script: expect.stringContaining('/recaptcha/enterprise.js?render=explicit&'),
  });
  for (const client of [turnstile, hcaptcha, recaptcha].map((p) => JSON.stringify(p.client({ siteKey: 'k', secret: 'the-secret' }))))
    expect(client).not.toContain('the-secret');
});
