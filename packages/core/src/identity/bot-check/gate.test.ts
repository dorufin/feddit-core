import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { writer } from '../../db/write.ts';
import { registerPasswordless } from '../../registration/register.ts';
import { cookieJar } from '../../testing/cookie-jar.ts';
import { truncateAll } from '../../testing/db.ts';
import { seedAccount, seedInvite, seedLocalInstance } from '../../testing/seed-a.ts';
import { recordingTransport, useMailTransport } from '../mail.ts';
import { createPending } from '../pending.ts';
import { carriedBotCheck, proveByCode, requestEmailProof } from '../proof.ts';
import { verifyBotCheck } from './config.ts';
import { TURNSTILE_TEST_TOKEN } from './turnstile.ts';

// The gate on sign-up: while a check is on, an address proven by email finishes only when its proof
// was asked for on the sign-up page after the check passed. A proof of an address with no account
// also starts from sign in, and a new code from the check page; neither may stand in for the check.
// A check that is on but cannot run refuses the same way. Turnstile's published test keys, answered
// without a call (turnstile.ts).

let mail: ReturnType<typeof recordingTransport>;
let inviteCode: string;
const ip = '203.0.113.21';

beforeEach(async () => {
  await truncateAll();
  await seedLocalInstance();
  mail = recordingTransport();
  useMailTransport(mail);
  vi.stubEnv('CAPTCHA_PROVIDER', '');
  const avery = await seedAccount('avery', { role: 'admin' });
  inviteCode = (await seedInvite(avery.actorId, { maxUses: 5 })).code;
});
afterEach(() => {
  useMailTransport(undefined);
  vi.unstubAllEnvs();
});

function checkOn() {
  vi.stubEnv('CAPTCHA_PROVIDER', 'turnstile');
  vi.stubEnv('CAPTCHA_SITE_KEY', '1x00000000000000000000AA');
  vi.stubEnv('CAPTCHA_SECRET_KEY', '1x0000000000000000000000000000000AA');
}

/** Asks for a proof as the page would (the sign-up page passes `botChecked` once its check passed), proves it, and tries to finish. */
async function signUp(input: string, purpose: 'sign-in' | 'sign-up', botChecked = false) {
  const before = mail.sent.length;
  const asked = await requestEmailProof({ input, ip, purpose }, { botChecked });
  if (!asked.ok) throw new Error(asked.reason);
  const jar = cookieJar(asked.cookies);
  await vi.waitFor(() => expect(mail.sent).toHaveLength(before + 1));
  const code = /^\d{6}$/m.exec(mail.sent.at(-1)?.text ?? '')?.[0] ?? '';
  return finish(jar, await proveByCode({ headers: jar.headers(), code, ip }));
}

async function finish(jar: ReturnType<typeof cookieJar>, proven: Awaited<ReturnType<typeof proveByCode>>) {
  if (proven.kind !== 'new') throw new Error(`not a new address: ${proven.kind}`);
  jar.apply(proven.cookies);
  return registerPasswordless({ headers: jar.headers(), name: 'ana', age: 30, inviteCode });
}

describe('while a check is on', () => {
  beforeEach(checkOn);

  test('a sign-up whose check passed finishes', async () => {
    const checked = await verifyBotCheck({ token: TURNSTILE_TEST_TOKEN, email: 'ana@example.test', ip, userAgent: null });
    expect(checked).toEqual({ ok: true, checked: true });
    expect(await signUp('ana@example.test', 'sign-up', checked.ok && checked.checked)).toMatchObject({ ok: true });
  });

  test('a pending sign-up proven from sign in needs the check', async () => {
    expect(await signUp('ana@example.test', 'sign-in')).toEqual({ ok: false, reason: 'botcheck.required' });
  });

  test('a pending sign-up from the sign-up page without the check needs it too', async () => {
    expect(await signUp('ana@example.test', 'sign-up')).toEqual({ ok: false, reason: 'botcheck.required' });
  });

  test('a new code keeps the check only for the same input, and only from a challenge that passed it', async () => {
    const passed = await requestEmailProof({ input: 'ana@example.test', ip, purpose: 'sign-up' }, { botChecked: true });
    const unchecked = await requestEmailProof({ input: 'ana@example.test', ip, purpose: 'sign-in' });
    if (!passed.ok || !unchecked.ok) throw new Error('not asked');
    expect(await carriedBotCheck(cookieJar(passed.cookies).headers(), ' ana@example.test ')).toBe(true);
    expect(await carriedBotCheck(cookieJar(passed.cookies).headers(), 'someone@example.test')).toBe(false);
    expect(await carriedBotCheck(cookieJar(unchecked.cookies).headers(), 'ana@example.test')).toBe(false);
    expect(await carriedBotCheck(new Headers(), 'ana@example.test')).toBe(false);
  });

  test('a sign-up proven by Google is not checked', async () => {
    const cookie = await writer().transaction((tx) =>
      createPending(tx, {
        email: 'ana@example.test',
        via: 'google',
        google: { sub: 'google-sub-1', name: 'Ana', idToken: 'id-token' },
        invite: null,
      }),
    );
    expect(await registerPasswordless({ headers: cookieJar([cookie]).headers(), name: 'ana', age: 30, inviteCode })).toMatchObject({
      ok: true,
    });
  });
});

describe('while a check is on but cannot run (CAPTCHA_PROVIDER set, its secret missing)', () => {
  beforeEach(() => {
    vi.stubEnv('CAPTCHA_PROVIDER', 'turnstile');
    vi.stubEnv('CAPTCHA_SITE_KEY', '1x00000000000000000000AA');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  test('the sign-up page refuses, and an emailed sign-up that did not pass a check cannot finish', async () => {
    expect(await verifyBotCheck({ token: TURNSTILE_TEST_TOKEN, email: 'ana@example.test', ip, userAgent: null })).toEqual({
      ok: false,
      reason: 'botcheck.unreachable',
    });
    expect(await signUp('ana@example.test', 'sign-in')).toEqual({ ok: false, reason: 'botcheck.required' });
  });

  test('one that passed a check before it broke still finishes', async () => {
    expect(await signUp('ana@example.test', 'sign-up', true)).toMatchObject({ ok: true });
  });

  test('a sign-up proven by Google is not checked', async () => {
    const cookie = await writer().transaction((tx) =>
      createPending(tx, {
        email: 'ana@example.test',
        via: 'google',
        google: { sub: 'google-sub-1', name: 'Ana', idToken: 'id-token' },
        invite: null,
      }),
    );
    expect(await registerPasswordless({ headers: cookieJar([cookie]).headers(), name: 'ana', age: 30, inviteCode })).toMatchObject({
      ok: true,
    });
  });
});

test('with no check on, nothing changes: a pending sign-up from sign in finishes', async () => {
  expect(await verifyBotCheck({ token: '', email: 'ana@example.test', ip, userAgent: null })).toEqual({ ok: true, checked: false });
  expect(await signUp('ana@example.test', 'sign-in')).toMatchObject({ ok: true });
});
