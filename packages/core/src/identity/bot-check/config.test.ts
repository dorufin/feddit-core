import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { desc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { db } from '../../db/read.ts';
import { modlog } from '../../db/tables/moderation.ts';
import { siteSettings } from '../../db/tables/site.ts';
import { writer } from '../../db/write.ts';
import { truncateAll } from '../../testing/db.ts';
import { seedAccount, seedLocalInstance, seedTwoFactor } from '../../testing/seed-a.ts';
import {
  botCheckAdmin,
  botCheckPage,
  botCheckStatus,
  changeBotCheckAs,
  mayFinishSignUp,
  verifyBotCheck,
  type BotCheckChange,
} from './config.ts';
import { setBotCheckFetch } from './provider.ts';

// The admin's bot check configuration (config.ts): sealed storage, precedence of the server
// variables, the form's checks, keeping or removing keys on a switch, who may change it, and that
// a check turned on that cannot run refuses email sign-up. Providers are stubs: no test reaches one.

const siteKey = '0x4AAAAAAAsitekey';
const secret = '0x4AAAAAAA-test-only-secret';
const hcSecret = '0xhcaptcha-test-only-secret';
let asked: URLSearchParams[];

let admin: ActingPrincipal;
beforeEach(async () => {
  await truncateAll();
  await seedLocalInstance();
  for (const name of ['CAPTCHA_PROVIDER', 'CAPTCHA_SITE_KEY', 'CAPTCHA_SECRET_KEY', 'CAPTCHA_PROJECT_ID', 'CAPTCHA_API_KEY'])
    vi.stubEnv(name, '');
  asked = [];
  // Every provider answers a pass for this instance (a.feddit-core.test), recording what it was sent.
  setBotCheckFetch(async (_input, init) => {
    asked.push(new URLSearchParams(String(init?.body)));
    return Response.json({ success: true, hostname: 'a.feddit-core.test', action: 'signup' });
  });
  const rosa = await seedAccount('rosa', { role: 'admin' });
  await seedTwoFactor(rosa.userId);
  admin = { kind: 'local', actorId: rosa.actorId, siteRole: 'admin' };
});
afterEach(() => {
  setBotCheckFetch(undefined);
  vi.unstubAllEnvs();
});

const save = (change: Partial<Extract<BotCheckChange, { kind: 'save' }>> = {}) =>
  changeBotCheckAs(admin, { kind: 'save', provider: 'turnstile', enabled: true, values: { siteKey, secret }, previous: 'keep', ...change });
const stored = async () =>
  JSON.stringify((await db().select().from(siteSettings).where(eq(siteSettings.key, 'bot_check.sign_up')))[0]?.value);
const view = async () => {
  const result = await botCheckAdmin(admin);
  if (!result.ok) throw new Error(result.reason);
  return result.botCheck;
};
const lastChanges = async () =>
  (await db().select({ details: modlog.details, public: modlog.public }).from(modlog).orderBy(desc(modlog.createdAt)).limit(1))[0];
const verify = () => verifyBotCheck({ token: 'token-1', email: 'ana@example.test', ip: '203.0.113.5', userAgent: null });

test('secrets are sealed at rest, unsealed only for the check, and never reach the admin view or the modlog', async () => {
  expect(await save()).toEqual({ ok: true, changed: true });
  expect(await stored()).not.toContain(secret);
  expect(await stored()).toMatch(/"secret":"v1\./);
  expect(await verify()).toEqual({ ok: true, checked: true });
  expect(asked.at(-1)?.get('secret')).toBe(secret);
  const shown = JSON.stringify(await view());
  expect(shown).not.toContain(secret);
  expect(shown).not.toContain('v1.');
  expect(await view()).toMatchObject({
    source: 'stored',
    provider: 'turnstile',
    enabled: true,
    active: true,
    saved: [{ id: 'turnstile', values: { siteKey }, secrets: ['secret'] }],
  });
  const logged = await lastChanges();
  expect(logged?.public).toBe(false);
  expect(JSON.stringify(logged?.details)).not.toContain(secret);
  expect(JSON.stringify(logged?.details)).not.toContain(siteKey);
  expect(logged?.details).toMatchObject({
    changes: {
      'bot_check.provider': { before: 'none', after: 'turnstile' },
      'bot_check.enabled': { before: false, after: true },
      'bot_check.turnstile.siteKey': { before: 'none', after: 'saved' },
      'bot_check.turnstile.secret': { before: 'none', after: 'saved' },
    },
  });
  // An empty secret keeps the saved one; a new one is logged as replaced.
  expect(await save({ values: { siteKey, secret: '' } })).toEqual({ ok: true, changed: false });
  expect(await save({ values: { siteKey, secret: `${secret}-2` } })).toEqual({ ok: true, changed: true });
  expect((await lastChanges())?.details).toMatchObject({
    changes: { 'bot_check.turnstile.secret': { before: 'saved', after: 'replaced' } },
  });
});

test('a sealed secret opens only in its own provider and field: moved, the check is broken and refuses email sign-up', async () => {
  await save();
  const row = (await db().select().from(siteSettings).where(eq(siteSettings.key, 'bot_check.sign_up')))[0];
  const value = row?.value as { provider: string; enabled: boolean; keys: Record<string, Record<string, string>> };
  const sealed = value.keys.turnstile?.secret ?? '';
  await writer()
    .update(siteSettings)
    .set({ value: { provider: 'hcaptcha', enabled: true, keys: { hcaptcha: { siteKey, secret: sealed } } } })
    .where(eq(siteSettings.key, 'bot_check.sign_up'));
  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(await botCheckStatus()).toBe('broken');
  expect(await botCheckPage()).toBe('broken');
  expect(await verify()).toEqual({ ok: false, reason: 'botcheck.unreachable' });
  expect(asked).toEqual([]);
  expect(logged).toHaveBeenCalledOnce();
  expect(String(logged.mock.calls[0]?.[0])).toContain('hcaptcha secret no longer unseals');
  expect(String(logged.mock.calls[0]?.[0])).not.toContain(sealed);
  logged.mockRestore();
  // An emailed sign-up that did not pass a check cannot finish; one that did, and Google's, still can.
  expect(await mayFinishSignUp({ via: 'email' })).toBe(false);
  expect(await mayFinishSignUp({ via: 'email', botChecked: true })).toBe(true);
  expect(await mayFinishSignUp({ via: 'google' })).toBe(true);
  expect(await view()).toMatchObject({ enabled: true, active: false, incomplete: [] });
});

test('a saved configuration that no longer reads is broken, logged only where it refuses, and a save replaces it', async () => {
  await writer()
    .insert(siteSettings)
    .values({ key: 'bot_check.sign_up', value: { provider: 'turnstile', enabled: 'yes' } });
  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(await botCheckStatus()).toBe('broken');
  expect(await botCheckPage()).toBe('broken');
  // The Finish page only sends the person back: nothing logged.
  expect(await mayFinishSignUp({ via: 'email' }, { quiet: true })).toBe(false);
  expect(logged).not.toHaveBeenCalled();
  expect(await mayFinishSignUp({ via: 'email' })).toBe(false);
  expect(logged).toHaveBeenCalledOnce();
  expect(String(logged.mock.calls[0]?.[0])).toContain('does not read');
  logged.mockRestore();
  // Saving it off writes over it, so sign-up opens again.
  expect(await save({ provider: null, enabled: false, values: {} })).toEqual({ ok: true, changed: true });
  expect(await stored()).toBeUndefined();
  expect(await botCheckStatus()).toBe('off');
});

test('the provider is asked only within the bot-check budget, per address typed from one client address', async () => {
  await save();
  for (let n = 0; n < 5; n++) expect(await verify()).toEqual({ ok: true, checked: true });
  expect(await verify()).toEqual({ ok: false, reason: 'rate.limited' });
  expect(asked).toHaveLength(5);
  // Another address from the same client address has its own budget.
  expect(await verifyBotCheck({ token: 'token-2', email: 'ben@example.test', ip: '203.0.113.5', userAgent: null })).toEqual({
    ok: true,
    checked: true,
  });
});

test('it is off unless a provider is chosen, its keys are complete, and it is turned on', async () => {
  expect(await botCheckPage()).toBeNull();
  expect(await save({ enabled: false })).toEqual({ ok: true, changed: true });
  expect(await botCheckStatus()).toBe('off');
  expect(await verify()).toEqual({ ok: true, checked: false });
  expect(await mayFinishSignUp({ via: 'email' })).toBe(true);
  // Turning it on without the secret is refused, and so is a site key that is not one; nothing is written.
  await changeBotCheckAs(admin, { kind: 'remove', provider: 'turnstile' });
  expect(await save({ values: { siteKey: 'not a key!' } })).toEqual({
    ok: false,
    reason: 'settings.invalid',
    fields: ['siteKey', 'secret'],
  });
  expect(await save({ provider: 'recaptcha', values: { route: 'assessment', siteKey } })).toEqual({
    ok: false,
    reason: 'settings.invalid',
    fields: ['projectId', 'apiKey'],
  });
  expect(await save({ provider: 'recaptcha', values: { siteKey, secret, threshold: '1.5' } })).toMatchObject({ fields: ['threshold'] });
  expect(await save()).toEqual({ ok: true, changed: true });
  expect(await botCheckPage()).toEqual({
    client: expect.objectContaining({ mode: 'turnstile', siteKey }),
    csp: expect.objectContaining({ script: ['https://challenges.cloudflare.com'] }),
  });
});

test('switching provider keeps the last one’s keys unless asked to remove them; Remove keys works per provider', async () => {
  await save();
  expect(await save({ provider: 'hcaptcha', values: { siteKey: '10000000-ffff', secret: hcSecret } })).toEqual({ ok: true, changed: true });
  expect((await view()).saved.map((saved) => saved.id)).toEqual(['turnstile', 'hcaptcha']);
  // Back to Turnstile with its kept keys, nothing typed; removing hCaptcha's on the way.
  expect(await save({ values: {}, previous: 'remove' })).toEqual({ ok: true, changed: true });
  expect(await view()).toMatchObject({ provider: 'turnstile', active: true, saved: [{ id: 'turnstile' }] });
  expect((await lastChanges())?.details).toMatchObject({
    changes: {
      'bot_check.provider': { before: 'hcaptcha', after: 'turnstile' },
      'bot_check.hcaptcha.secret': { before: 'saved', after: 'none' },
    },
  });
  // Removing the chosen provider's keys turns the check off.
  expect(await changeBotCheckAs(admin, { kind: 'remove', provider: 'turnstile' })).toEqual({ ok: true, changed: true });
  expect(await view()).toMatchObject({ provider: 'turnstile', enabled: false, active: false, saved: [] });
  // None, with no keys left: the row goes.
  expect(await save({ provider: null, values: {} })).toEqual({ ok: true, changed: true });
  expect(await stored()).toBeUndefined();
});

describe('server variables', () => {
  test('complete, they win: the view is the server, read only, with no secret', async () => {
    await save({ enabled: false });
    vi.stubEnv('CAPTCHA_PROVIDER', 'hcaptcha');
    vi.stubEnv('CAPTCHA_SITE_KEY', '10000000-ffff');
    vi.stubEnv('CAPTCHA_SECRET_KEY', hcSecret);
    expect(await botCheckPage()).toMatchObject({ client: { mode: 'hcaptcha', siteKey: '10000000-ffff' } });
    expect(await verify()).toEqual({ ok: true, checked: true });
    expect(asked.at(-1)?.get('secret')).toBe(hcSecret);
    const shown = await view();
    expect(shown).toMatchObject({
      source: 'server',
      provider: 'hcaptcha',
      active: true,
      serverVariables: ['CAPTCHA_PROVIDER', 'CAPTCHA_SITE_KEY', 'CAPTCHA_SECRET_KEY'],
      saved: [{ id: 'hcaptcha', values: { siteKey: '10000000-ffff' }, secrets: ['secret'] }],
    });
    expect(JSON.stringify(shown)).not.toContain(hcSecret);
    expect(await save()).toEqual({ ok: false, reason: 'settings.invalid', fields: [] });
  });

  test('incomplete or unknown, they break the check and are named; the stored configuration does not stand in', async () => {
    await save();
    vi.stubEnv('CAPTCHA_PROVIDER', 'recaptcha');
    vi.stubEnv('CAPTCHA_SITE_KEY', '6Lsite');
    vi.stubEnv('CAPTCHA_RECAPTCHA_ROUTE', 'assessment');
    expect(await view()).toMatchObject({
      source: 'stored',
      provider: 'turnstile',
      active: false,
      incomplete: ['CAPTCHA_PROJECT_ID', 'CAPTCHA_API_KEY'],
    });
    expect(await botCheckPage()).toBe('broken');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await verify()).toEqual({ ok: false, reason: 'botcheck.unreachable' });
    expect(asked).toEqual([]);
    expect(String(logged.mock.calls[0]?.[0])).toContain('CAPTCHA_PROJECT_ID, CAPTCHA_API_KEY');
    expect(await mayFinishSignUp({ via: 'email' })).toBe(false);
    expect(await mayFinishSignUp({ via: 'google' })).toBe(true);
    logged.mockRestore();
    // With nothing stored, too: an unknown provider is broken, not off.
    await save({ provider: null, values: {} });
    vi.stubEnv('CAPTCHA_PROVIDER', 'acme');
    expect(await view()).toMatchObject({ provider: null, active: false, incomplete: ['CAPTCHA_PROVIDER'] });
    expect(await botCheckStatus()).toBe('broken');
  });
});

test('a missing token is refused without a call; an unreachable provider refuses sign-up', async () => {
  await save();
  expect(await verifyBotCheck({ token: ' ', email: 'ana@example.test', ip: null, userAgent: null })).toEqual({
    ok: false,
    reason: 'botcheck.failed',
  });
  expect(asked).toEqual([]);
  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  setBotCheckFetch(async () => new Response('', { status: 503 }));
  expect(await verify()).toEqual({ ok: false, reason: 'botcheck.unreachable' });
  expect(logged).toHaveBeenCalledOnce();
  expect(String(logged.mock.calls[0]?.[0])).not.toContain(secret);
  logged.mockRestore();
});

test('only an admin whose account has two-factor on may read or change it', async () => {
  const member = await seedAccount('sam');
  const noTwoFactor = await seedAccount('tess', { role: 'admin' });
  for (const [principal, reason] of [
    [{ kind: 'local', actorId: member.actorId, siteRole: 'user' }, 'auth.admin_required'],
    [{ kind: 'local', actorId: noTwoFactor.actorId, siteRole: 'admin' }, 'admin.two_factor_required'],
  ] as const) {
    expect(await botCheckAdmin(principal)).toEqual({ ok: false, reason });
    expect(await changeBotCheckAs(principal, { kind: 'remove', provider: 'turnstile' })).toMatchObject({ ok: false, reason });
  }
});
