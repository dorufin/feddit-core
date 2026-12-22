import type { CurrentSession } from '@feddit-core/core/identity/session';
import { beforeEach, expect, test, vi } from 'vitest';

// Create account's POST, for the dialog (JSON) and the page without scripts (a 303 and the session's flash). Core
// is stubbed: its rules have their own tests (core identity/create.test.ts), so these check what reaches it, what
// comes back, and that no address ever carries what was typed.

const origin = 'https://feddit.test';
const path = '/admin/registration/create-account';
const sessionId = '019a0000-0000-7000-8000-0000000000a3';
const actorId = '019a0000-0000-7000-8000-0000000000a2';
const core = vi.hoisted(() => ({ createAccountAs: vi.fn(), putFlash: vi.fn() }));
const signedIn = vi.hoisted(() => ({ session: null as CurrentSession | null }));
vi.mock('@feddit-core/core/identity/create', () => ({ createAccountAs: core.createAccountAs }));
vi.mock('@feddit-core/core/identity/flash', () => ({ putFlash: core.putFlash }));
vi.mock('../../../../server/auth.ts', async (original) => {
  const real = await original<typeof import('../../../../server/auth.ts')>();
  return { ...real, formSession: async (request: Request) => real.withSession(request, signedIn.session) };
});
const { handleCreateAccountPost } = await import('./-post.ts');

beforeEach(() => {
  signedIn.session = {
    view: {
      userId: '019a0000-0000-7000-8000-0000000000a1',
      actorId,
      name: 'mira',
      displayName: null,
      siteRole: 'admin',
      emailVerified: true,
      twoFactorEnabled: true,
      ageDeclaredAt: null,
    },
    sessionId,
    email: 'mira@example.test',
    role: 'admin',
    sessionCreatedAt: new Date(),
    setCookies: ['session=fresh'],
  };
  core.createAccountAs.mockReset().mockResolvedValue({ ok: true, actorId });
  core.putFlash.mockReset().mockResolvedValue(undefined);
});

const typed = { username: 'june_alder', email: 'june@example.test', ageConfirmed: 'on' };
function post(fields: Record<string, string>, { json = false, from = origin } = {}) {
  const headers = new Headers({ host: 'feddit.test', origin: from, ...(json && { accept: 'application/json' }) });
  return handleCreateAccountPost(new Request(`${origin}${path}`, { method: 'POST', headers, body: new URLSearchParams(fields) }));
}
const flashed = () => JSON.parse(core.putFlash.mock.lastCall?.[2]);

test('an account is made: the dialog gets it as JSON, the page in the flash behind a bare address', async () => {
  const answer = await post({ ...typed, username: ' june_alder ' }, { json: true });
  expect(core.createAccountAs).toHaveBeenCalledWith(
    { kind: 'local', actorId, siteRole: 'admin' },
    { name: 'june_alder', email: 'june@example.test', ageConfirmed: true },
  );
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({ created: { name: 'june_alder', email: 'june@example.test' } });
  expect(answer.headers.get('set-cookie')).toBe('session=fresh');
  expect(core.putFlash).not.toHaveBeenCalled();

  const plain = await post(typed);
  expect(plain.status).toBe(303);
  expect(plain.headers.get('location')).toBe(path);
  expect(core.putFlash).toHaveBeenCalledWith(sessionId, 'create-account', expect.any(String));
  expect(flashed()).toEqual({ created: { name: 'june_alder', email: 'june@example.test' } });
});

test.each(['name.invalid', 'name.taken', 'email.invalid', 'email.taken', 'age.declaration_required'])(
  '%s comes back as its code, with what was typed kept for the page and never in its address',
  async (reason) => {
    core.createAccountAs.mockResolvedValue({ ok: false, reason });
    const answer = await post(typed, { json: true });
    expect(answer.status).toBe(400);
    expect(await answer.json()).toEqual({ error: reason });
    expect(core.putFlash).not.toHaveBeenCalled();

    const plain = await post({ username: typed.username, email: typed.email });
    expect(core.createAccountAs).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ ageConfirmed: false }));
    expect(plain.headers.get('location')).toBe(path);
    expect(flashed()).toEqual({ error: reason, typed: { username: 'june_alder', email: 'june@example.test', ageConfirmed: false } });
  },
);

test.each(['auth.admin_required', 'admin.two_factor_required'])('%s is refused with nothing typed kept', async (reason) => {
  core.createAccountAs.mockResolvedValue({ ok: false, reason });
  expect((await post(typed)).headers.get('location')).toBe(`${path}?error=${reason}`);
  expect(await (await post(typed, { json: true })).json()).toEqual({ error: reason });
  expect(core.putFlash).not.toHaveBeenCalled();
});

test('another origin is refused, and someone signed out is sent to sign in; core is not asked', async () => {
  expect((await post(typed, { from: 'https://evil.test' })).status).toBe(403);
  signedIn.session = null;
  const signIn = `/auth/sign-in?redirect=${encodeURIComponent(path)}`;
  expect((await post(typed)).headers.get('location')).toBe(signIn);
  expect(await (await post(typed, { json: true })).json()).toEqual({ redirect: signIn });
  expect(core.createAccountAs).not.toHaveBeenCalled();
});
