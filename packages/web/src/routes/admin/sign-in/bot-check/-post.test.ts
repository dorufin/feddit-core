import type { CurrentSession } from '@feddit-core/core/identity/session';
import { beforeEach, expect, test, vi } from 'vitest';

// The Bot check form's post: what reaches core, and where each answer sends the browser. A refused
// save goes back with the fields to mark and what was typed, never a secret. The session and core
// are stubbed (core's bot-check/config.test.ts covers the checks themselves).

const origin = 'https://feddit.test';
const secret = 'never-in-an-address-0001';
const admin: CurrentSession = vi.hoisted(() => ({
  view: {
    userId: '019a0000-0000-7000-8000-0000000000a1',
    actorId: '019a0000-0000-7000-8000-0000000000a2',
    name: 'mira',
    displayName: null,
    siteRole: 'admin',
    emailVerified: true,
    twoFactorEnabled: true,
    ageDeclaredAt: null,
  },
  sessionId: '019a0000-0000-7000-8000-0000000000a3',
  email: 'mira@example.test',
  role: 'admin',
  sessionCreatedAt: new Date(),
  setCookies: [],
}));
const core = vi.hoisted(() => ({ changeBotCheckAs: vi.fn(), botCheckAdmin: vi.fn() }));
vi.mock('@feddit-core/core/identity/bot-check/config', () => core);
vi.mock('../../../../server/auth.ts', async (original) => {
  const real = await original<typeof import('../../../../server/auth.ts')>();
  return { ...real, formSession: async (request: Request) => real.withSession(request, admin) };
});
const { Route } = await import('./index.tsx');

beforeEach(() => core.changeBotCheckAs.mockReset());

type Handler = (context: { request: Request }) => Promise<Response>;
async function post(fields: Record<string, string>): Promise<string | null> {
  const handlers = Route.options.server?.handlers;
  const handler = typeof handlers === 'object' && handlers && 'POST' in handlers ? handlers.POST : undefined;
  if (typeof handler !== 'function') throw new Error('the page has no POST handler');
  const headers = new Headers({ host: 'feddit.test', origin });
  const response = await (handler as Handler)({
    request: new Request(`${origin}/admin/sign-in/bot-check`, { method: 'POST', headers, body: new URLSearchParams(fields) }),
  });
  return response.headers.get('location');
}

const principal = expect.objectContaining({ actorId: admin.view.actorId });

test('a save reaches core with the provider, the switch, the keep-or-remove choice and the chosen provider’s fields only', async () => {
  core.changeBotCheckAs.mockResolvedValueOnce({ ok: true, changed: true });
  const sent = {
    intent: 'save',
    provider: 'hcaptcha',
    enabled: 'on',
    previous: 'remove',
    'field.hcaptcha.siteKey': 'k-1',
    'field.hcaptcha.secret': secret,
    // Turnstile's fields, still on a page whose scripts had not run when hCaptcha was chosen: not hCaptcha's.
    'field.turnstile.siteKey': 'ts-1',
  };
  expect(await post(sent)).toBe('/admin/sign-in/bot-check?saved=1');
  expect(core.changeBotCheckAs).toHaveBeenLastCalledWith(principal, {
    kind: 'save',
    provider: 'hcaptcha',
    enabled: true,
    values: { siteKey: 'k-1', secret },
    previous: 'remove',
  });
  core.changeBotCheckAs.mockResolvedValueOnce({ ok: true, changed: false });
  await post({ intent: 'save', provider: 'none' });
  expect(core.changeBotCheckAs).toHaveBeenLastCalledWith(principal, {
    kind: 'save',
    provider: null,
    enabled: false,
    values: {},
    previous: 'keep',
  });
});

test('a refused save goes back with the fields to mark and what was typed, never a secret', async () => {
  core.changeBotCheckAs.mockResolvedValueOnce({ ok: false, reason: 'settings.invalid', fields: ['projectId'] });
  const location = await post({
    intent: 'save',
    provider: 'recaptcha',
    enabled: 'on',
    'field.recaptcha.route': 'assessment',
    'field.recaptcha.siteKey': '6Lsite',
    'field.recaptcha.apiKey': secret,
  });
  expect(location).not.toContain(secret);
  const back = new URL(location ?? '', origin).searchParams;
  expect(Object.fromEntries(back)).toMatchObject({ error: 'settings.invalid', fields: 'projectId', provider: 'recaptcha', enabled: 'on' });
  expect(Object.fromEntries(new URLSearchParams(back.get('typed') ?? ''))).toEqual({ route: 'assessment', siteKey: '6Lsite' });
});

test('Remove keys names one provider; anything else is refused before core', async () => {
  core.changeBotCheckAs.mockResolvedValueOnce({ ok: true, changed: true });
  expect(await post({ intent: 'remove', provider: 'turnstile' })).toBe('/admin/sign-in/bot-check?removed=turnstile');
  expect(core.changeBotCheckAs).toHaveBeenLastCalledWith(principal, { kind: 'remove', provider: 'turnstile' });
  core.changeBotCheckAs.mockClear();
  expect(await post({ intent: 'remove', provider: 'acme' })).toBe('/admin/sign-in/bot-check?error=settings.invalid');
  expect(await post({ intent: 'save', provider: 'acme' })).toBe('/admin/sign-in/bot-check?error=settings.invalid');
  expect(core.changeBotCheckAs).not.toHaveBeenCalled();
});
