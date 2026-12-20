import type { Proven } from '@feddit-core/core/identity/proven';
import type { CurrentSession } from '@feddit-core/core/identity/session';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { hostileReturns, ordinaryReturns } from '../../server/__fixtures__/return-addresses.ts';

// The email-first and Google handlers (B): where each proof leads (-proven.ts) and where a refusal goes back to,
// with core stubbed. Google is never reached: startGoogle and finishGoogle are stubs here, as useGoogleProvider's
// stub provider is in core's own tests (core/identity/google.test.ts). Every address a request names stays on
// this site (server/__fixtures__/return-addresses.ts).

const origin = 'https://feddit.test';
const userId = '019a0000-0000-7000-8000-0000000000a1';
const sessionId = '019a0000-0000-7000-8000-0000000000a3';

const core = vi.hoisted(() => ({
  requestEmailProof: vi.fn(),
  proveByCode: vi.fn(),
  proveByLink: vi.fn(),
  readEmailChallenge: vi.fn(),
  completeSignIn: vi.fn(),
  startGoogle: vi.fn(),
  finishGoogle: vi.fn(),
  registerPasswordless: vi.fn(),
  currentSession: vi.fn(),
  putFlash: vi.fn(),
  verifyBotCheck: vi.fn(),
  botCheckStatus: vi.fn(),
  carriedBotCheck: vi.fn(),
}));
vi.mock('@feddit-core/core/identity/proof', () => ({
  requestEmailProof: core.requestEmailProof,
  proveByCode: core.proveByCode,
  proveByLink: core.proveByLink,
  readEmailChallenge: core.readEmailChallenge,
  carriedBotCheck: core.carriedBotCheck,
}));
vi.mock('@feddit-core/core/identity/bot-check/config', () => ({
  verifyBotCheck: core.verifyBotCheck,
  botCheckStatus: core.botCheckStatus,
  botCheckPage: async () => null,
}));
vi.mock('@feddit-core/core/identity/sign-in', () => ({ completeSignIn: core.completeSignIn }));
vi.mock('@feddit-core/core/identity/google', () => ({
  startGoogle: core.startGoogle,
  finishGoogle: core.finishGoogle,
  googleEnabled: async () => true,
}));
vi.mock('@feddit-core/core/registration/register', () => ({ registerPasswordless: core.registerPasswordless }));
vi.mock('@feddit-core/core/identity/session', () => ({ currentSession: core.currentSession }));
vi.mock('@feddit-core/core/identity/flash', () => ({ putFlash: core.putFlash, takeFlash: async () => null }));
vi.mock('@feddit-core/core/identity/handles', () => ({ localHandles: async () => ({ origin, host: 'feddit.test' }) }));
vi.mock('@feddit-core/core/identity/throttle', () => ({ attempt: async () => ({ allowed: true, refund: async () => {} }) }));
vi.mock('@feddit-core/core/identity/auth', () => ({
  auth: async () => ({ $context: Promise.resolve({ authCookies: { sessionToken: { attributes: { secure: true } } } }) }),
}));
const signedIn = vi.hoisted(() => ({ session: null as CurrentSession | null }));
vi.mock('../../server/auth.ts', async (original) => {
  const real = await original<typeof import('../../server/auth.ts')>();
  return {
    ...real,
    formSession: async (request: Request) => real.withSession(request, signedIn.session),
    clientIp: () => '203.0.113.9',
    forwardedHeaders: () => new Headers(),
  };
});

const { Route: signIn } = await import('./sign-in.tsx');
const { Route: signUp } = await import('./sign-up.tsx');
const { Route: check } = await import('./check.tsx');
const { Route: email } = await import('./email.tsx');
const { Route: finish } = await import('./finish.tsx');
const { Route: googleStart } = await import('./google/index.tsx');
const { Route: googleReturn } = await import('./google/return.ts');

type Handler = (context: { request: Request }) => unknown;
/** A route's handler for `method`; only `request` is read. */
function handlerOf(route: { options: { server?: { handlers?: unknown } } }, method: 'GET' | 'POST'): Handler {
  const handlers = route.options.server?.handlers;
  const handler =
    typeof handlers === 'object' && handlers && method in handlers ? (handlers as Record<string, unknown>)[method] : undefined;
  if (typeof handler !== 'function') throw new Error(`the route has no ${method} handler`);
  return handler as Handler;
}

function form(path: string, fields: Record<string, string>, headers: Record<string, string> = {}): Request {
  return new Request(`${origin}${path}`, {
    method: 'POST',
    headers: { host: 'feddit.test', origin, ...headers },
    body: new URLSearchParams(fields),
  });
}

/** The 303's Location and Set-Cookie values. */
async function answer(sent: unknown): Promise<{ location: string | null; cookies: string[] }> {
  const response = await sent;
  if (!(response instanceof Response)) throw new Error('the handler did not answer with a Response');
  expect(response.status).toBe(303);
  return { location: response.headers.get('location'), cookies: response.headers.getSetCookie() };
}

const postCode = (fields: Record<string, string> = {}) =>
  answer(handlerOf(check, 'POST')({ request: form('/auth/check', { intent: 'code', code: '123456', ...fields }) }));
const googleBack = (query = 'state=s&code=c') =>
  answer(
    handlerOf(googleReturn, 'GET')({ request: new Request(`${origin}/auth/google/return?${query}`, { headers: { host: 'feddit.test' } }) }),
  );

const member = (over: Partial<Extract<Proven, { kind: 'member' }>> = {}): Proven => ({
  kind: 'member',
  userId,
  wiped: false,
  redirect: '/c/lanterns',
  cookies: ['feddit-core.email_challenge=; Max-Age=0'],
  ...over,
});

beforeEach(() => {
  signedIn.session = null;
  for (const mock of Object.values(core)) mock.mockReset();
  core.completeSignIn.mockResolvedValue({ ok: true, cookies: ['feddit-core.session_token=abc.sig; Path=/'], twoFactor: false });
  core.requestEmailProof.mockResolvedValue({ ok: true, cookies: ['feddit-core.email_challenge=id.sig; Path=/'] });
  core.verifyBotCheck.mockResolvedValue({ ok: true, checked: false });
  core.botCheckStatus.mockResolvedValue('off');
  core.carriedBotCheck.mockResolvedValue(false);
});

describe('a proof', () => {
  test('of a member signs in with the proof cookies first, then the session, and goes where the sign-in started', async () => {
    core.proveByCode.mockResolvedValue(member());
    expect(await postCode()).toEqual({
      location: '/c/lanterns',
      cookies: ['feddit-core.email_challenge=; Max-Age=0', 'feddit-core.session_token=abc.sig; Path=/'],
    });
    expect(core.completeSignIn).toHaveBeenCalledWith(userId, expect.any(Headers));
  });

  test('of a member with two-factor goes to the two-factor step, carrying where to go', async () => {
    core.proveByCode.mockResolvedValue(member());
    core.completeSignIn.mockResolvedValue({ ok: true, cookies: ['feddit-core.two_factor=x; Path=/'], twoFactor: true });
    expect((await postCode()).location).toBe('/auth/two-factor?redirect=%2Fc%2Flanterns');
  });

  test('that wiped an unverified account leaves the notice for the new session and passes the notice page', async () => {
    core.proveByLink.mockResolvedValue(member({ wiped: true }));
    core.currentSession.mockResolvedValue({ sessionId });
    const sent = await answer(handlerOf(email, 'POST')({ request: form('/auth/email', { token: 'id.secret' }) }));
    expect(sent.location).toBe('/auth/signed-in?redirect=%2Fc%2Flanterns');
    expect(core.currentSession.mock.calls[0]?.[0].get('cookie')).toBe('feddit-core.session_token=abc.sig');
    expect(core.putFlash).toHaveBeenCalledWith(sessionId, 'sign-in-wiped', 'yes');
  });

  test('of a new address goes to Finish your account with the pending cookie', async () => {
    core.proveByCode.mockResolvedValue({ kind: 'new', redirect: null, cookies: ['feddit-core.pending_signup=p.sig'] });
    expect(await postCode()).toEqual({ location: '/auth/finish', cookies: ['feddit-core.pending_signup=p.sig'] });
  });

  test('for an account that cannot sign in goes back with the reason', async () => {
    core.proveByCode.mockResolvedValue(member());
    core.completeSignIn.mockResolvedValue({ ok: false, reason: 'target.deleted' });
    expect((await postCode({ redirect: '/c/x' })).location).toBe('/auth/check?redirect=%2Fc%2Fx&error=target.deleted');
  });

  test('refused goes back to the check page with the reason, keeping where to go and the invite', async () => {
    core.proveByCode.mockResolvedValue({ kind: 'refused', reason: 'code.invalid', cookies: [] });
    expect((await postCode({ redirect: '/c/x', invite: 'PB-2222-2222' })).location).toBe(
      '/auth/check?error=code.invalid&redirect=%2Fc%2Fx&invite=PB-2222-2222',
    );
  });

  test.each(hostileReturns)('never leaves the site: %s', async (_label, target) => {
    core.proveByCode.mockResolvedValue(member({ redirect: target }));
    expect((await postCode()).location).toBe('/');
    core.proveByCode.mockResolvedValue({ kind: 'new', redirect: target, cookies: [] });
    expect((await postCode()).location).toBe('/auth/finish');
  });

  test.each(ordinaryReturns)('keeps an address on this site: %s', async (target) => {
    core.proveByCode.mockResolvedValue(member({ redirect: target }));
    expect((await postCode()).location).toBe(target);
  });
});

test('sign in and sign up always go on to Check your email, carrying where to go and the invite', async () => {
  const inAnswer = await answer(handlerOf(signIn, 'POST')({ request: form('/auth/sign-in', { identifier: '@nobody', redirect: '/c/x' }) }));
  expect(inAnswer).toEqual({ location: '/auth/check?redirect=%2Fc%2Fx', cookies: ['feddit-core.email_challenge=id.sig; Path=/'] });
  expect(core.requestEmailProof).toHaveBeenLastCalledWith({ input: '@nobody', ip: '203.0.113.9', purpose: 'sign-in', redirect: '/c/x' });
  const upAnswer = await answer(
    handlerOf(signUp, 'POST')({ request: form('/auth/sign-up', { email: 'ana@example.test', invite: ' PB-2222-2222 ' }) }),
  );
  expect(upAnswer.location).toBe('/auth/check?invite=PB-2222-2222');
  expect(core.requestEmailProof).toHaveBeenLastCalledWith(
    { input: 'ana@example.test', ip: '203.0.113.9', purpose: 'sign-up', invite: 'PB-2222-2222' },
    { botChecked: false },
  );
  core.requestEmailProof.mockResolvedValue({ ok: false, reason: 'rate.limited' });
  expect((await answer(handlerOf(signIn, 'POST')({ request: form('/auth/sign-in', { identifier: 'x' }) }))).location).toBe(
    '/auth/sign-in?error=rate.limited',
  );
});

describe('the bot check', () => {
  const signUpWith = (fields: Record<string, string>) =>
    answer(handlerOf(signUp, 'POST')({ request: form('/auth/sign-up', { email: 'ana@example.test', invite: 'PB-2222-2222', ...fields }) }));

  test('sign up asks the provider about the posted token before any proof, and records only a check that passed', async () => {
    core.verifyBotCheck.mockResolvedValue({ ok: true, checked: true });
    expect((await signUpWith({ 'bot-check-token': 'tok' })).location).toBe('/auth/check?invite=PB-2222-2222');
    expect(core.verifyBotCheck).toHaveBeenLastCalledWith({ token: 'tok', email: 'ana@example.test', ip: '203.0.113.9', userAgent: null });
    expect(core.requestEmailProof).toHaveBeenLastCalledWith(expect.objectContaining({ purpose: 'sign-up' }), { botChecked: true });
  });

  test('an address that could not sign up is refused before the provider is asked', async () => {
    expect((await signUpWith({ email: 'not an address', 'bot-check-token': 'tok' })).location).toBe(
      '/auth/sign-up?error=email.invalid&invite=PB-2222-2222',
    );
    expect(core.verifyBotCheck).not.toHaveBeenCalled();
    expect(core.requestEmailProof).not.toHaveBeenCalled();
  });

  test.each(['botcheck.failed', 'botcheck.unreachable', 'rate.limited'])(
    'a refused check (%s) goes back to sign up and starts no proof',
    async (reason) => {
      core.verifyBotCheck.mockResolvedValue({ ok: false, reason });
      expect((await signUpWith({ botChecked: 'true' })).location).toBe(`/auth/sign-up?error=${reason}&invite=PB-2222-2222`);
      expect(core.requestEmailProof).not.toHaveBeenCalled();
    },
  );

  test('a new code keeps what the live challenge passed, never what the form says', async () => {
    const resend = (carried: boolean) => {
      core.carriedBotCheck.mockResolvedValueOnce(carried);
      return answer(
        handlerOf(
          check,
          'POST',
        )({
          request: form('/auth/check', { intent: 'resend', input: 'ana@example.test', purpose: 'sign-up', botChecked: 'true' }),
        }),
      );
    };
    await resend(false);
    expect(core.carriedBotCheck).toHaveBeenLastCalledWith(expect.any(Headers), 'ana@example.test');
    expect(core.requestEmailProof).toHaveBeenLastCalledWith(expect.objectContaining({ input: 'ana@example.test' }), { botChecked: false });
    await resend(true);
    expect(core.requestEmailProof).toHaveBeenLastCalledWith(expect.anything(), { botChecked: true });
  });

  test.each(['on', 'broken'])(
    'while a check is %s, a sign-up resend that carries none goes back to sign up, mailing nothing',
    async (status) => {
      core.botCheckStatus.mockResolvedValue(status);
      const resend = (carried: boolean, purpose = 'sign-up') => {
        core.carriedBotCheck.mockResolvedValueOnce(carried);
        const fields = { intent: 'resend', input: 'ana@example.test', purpose, invite: 'PB-2222-2222' };
        return answer(handlerOf(check, 'POST')({ request: form('/auth/check', fields) }));
      };
      expect((await resend(false)).location).toBe('/auth/sign-up?error=botcheck.required&invite=PB-2222-2222');
      expect(core.requestEmailProof).not.toHaveBeenCalled();
      // Carried, or signing in: a new code as before.
      expect((await resend(true)).location).toBe('/auth/check?invite=PB-2222-2222&sent=yes');
      expect((await resend(false, 'sign-in')).location).toBe('/auth/check?invite=PB-2222-2222&sent=yes');
      expect(core.requestEmailProof).toHaveBeenCalledTimes(2);
    },
  );

  test('Finish sends a pending sign-up that needs the check back to sign up', async () => {
    core.registerPasswordless.mockResolvedValue({ ok: false, reason: 'botcheck.required' });
    const fields = { invite: 'PB-2222-2222', username: 'ana', day: '14', month: '3', year: '1994', terms: 'on' };
    expect((await answer(handlerOf(finish, 'POST')({ request: form('/auth/finish', fields) }))).location).toBe(
      '/auth/sign-up?error=botcheck.required&invite=PB-2222-2222',
    );
  });
});

test('the email link is spent only by its POST; a spent link goes back without the token', async () => {
  core.proveByLink.mockResolvedValue({ kind: 'refused', reason: 'link.expired', cookies: [] });
  expect((await answer(handlerOf(email, 'POST')({ request: form('/auth/email', { token: 'id.secret' }) }))).location).toBe(
    '/auth/email?error=link.expired',
  );
  expect(email.options.server?.handlers).not.toHaveProperty('GET');
});

describe('Finish your account', () => {
  const fields = { invite: 'PB-2222-2222', username: 'ana', day: '14', month: '3', year: '1994', terms: 'on' };
  const post = (over: Record<string, string> = {}) =>
    answer(handlerOf(finish, 'POST')({ request: form('/auth/finish', { ...fields, ...over }) }));

  test('creates the account, signed in, and goes where the sign-up started', async () => {
    core.registerPasswordless.mockResolvedValue({ ok: true, cookies: ['feddit-core.session_token=new'] });
    expect(await post({ redirect: '/c/lanterns' })).toEqual({ location: '/c/lanterns', cookies: ['feddit-core.session_token=new'] });
    expect(core.registerPasswordless).toHaveBeenCalledWith({
      headers: expect.any(Headers),
      name: 'ana',
      age: expect.any(Number),
      inviteCode: fields.invite,
      answers: {},
    });
  });

  test('passes the sign-up answers to core, and keeps none of them in the address after a refusal', async () => {
    core.registerPasswordless.mockResolvedValue({ ok: false, reason: 'signup.answer_required' });
    const choice = '019a0000-0000-7000-8000-0000000000f1';
    const text = '019a0000-0000-7000-8000-0000000000f2';
    const refused = await post({ [`q.${choice}`]: 'other', [`t.${choice}.other`]: 'A podcast', [`t.${text}`]: 'Kites' });
    expect(core.registerPasswordless).toHaveBeenCalledWith(
      expect.objectContaining({ answers: { [choice]: { value: 'other', other: 'A podcast' }, [text]: { value: 'Kites' } } }),
    );
    const kept = new URL(refused.location ?? '', origin).searchParams;
    expect(kept.get('error')).toBe('signup.answer_required');
    expect([...kept.keys()]).toEqual(['error', 'invite', 'username']);
    expect(refused.location).not.toMatch(/other|podcast|Kites/);
  });

  test('asks for the terms before anything else', async () => {
    expect((await post({ terms: '' })).location).toBe('/auth/finish?error=terms.required&invite=PB-2222-2222&username=ana');
    expect(core.registerPasswordless).not.toHaveBeenCalled();
  });

  test('an under-16 answer sets the age gate; an expired sign-up starts again', async () => {
    core.registerPasswordless.mockResolvedValue({ ok: false, reason: 'age.under_16' });
    const young = await post();
    expect(young.location).toBe('/auth/finish');
    expect(young.cookies[0]).toMatch(/^feddit-core\.age_gate=1;/);
    core.registerPasswordless.mockResolvedValue({ ok: false, reason: 'signup.expired' });
    expect((await post()).location).toBe('/auth/sign-up?error=signup.expired&invite=PB-2222-2222');
    core.registerPasswordless.mockResolvedValue({ ok: false, reason: 'name.taken' });
    expect((await post()).location).toBe('/auth/finish?error=name.taken&invite=PB-2222-2222&username=ana');
  });

  test('an age-gated browser is not let through', async () => {
    const gated = await answer(handlerOf(finish, 'POST')({ request: form('/auth/finish', fields, { cookie: 'feddit-core.age_gate=1' }) }));
    expect(gated.location).toBe('/auth/finish');
    expect(core.registerPasswordless).not.toHaveBeenCalled();
  });
});

describe('Google', () => {
  test('the button starts a sign-in trip with the invite and where to go, and sends the browser to Google', async () => {
    core.startGoogle.mockResolvedValue({
      ok: true,
      url: 'https://accounts.google.test/auth?state=s',
      cookies: ['feddit-core.google_state=s.sig'],
    });
    const sent = await answer(
      handlerOf(googleStart, 'POST')({ request: form('/auth/google', { redirect: '/c/x', invite: 'PB-2222-2222' }) }),
    );
    expect(sent).toEqual({ location: 'https://accounts.google.test/auth?state=s', cookies: ['feddit-core.google_state=s.sig'] });
    expect(core.startGoogle).toHaveBeenCalledWith({ intent: 'sign-in', ip: '203.0.113.9', redirect: '/c/x', invite: 'PB-2222-2222' });
  });

  test('a start Google refuses comes back to the Google page; a cross-site post is refused', async () => {
    core.startGoogle.mockResolvedValue({ ok: false, reason: 'google.failed' });
    expect((await answer(handlerOf(googleStart, 'POST')({ request: form('/auth/google', {}) }))).location).toBe(
      '/auth/google?error=google.failed',
    );
    const forged = await handlerOf(googleStart, 'POST')({ request: form('/auth/google', {}, { origin: 'https://attacker.example' }) });
    expect(forged instanceof Response && forged.status).toBe(403);
  });

  test('the return passes the query, the browser and its session, and a member signs in', async () => {
    signedIn.session = { view: { userId }, sessionId, setCookies: [] } as unknown as CurrentSession;
    core.finishGoogle.mockResolvedValue(member({ cookies: ['feddit-core.google_state=; Max-Age=0'] }));
    expect(await googleBack('state=s&code=c')).toEqual({
      location: '/c/lanterns',
      cookies: ['feddit-core.google_state=; Max-Age=0', 'feddit-core.session_token=abc.sig; Path=/'],
    });
    expect(core.finishGoogle).toHaveBeenCalledWith({
      query: { state: 's', code: 'c', error: undefined },
      headers: expect.any(Headers),
      session: { userId, sessionId },
    });
  });

  test('a link goes back to the address settings named, never off the site', async () => {
    core.finishGoogle.mockResolvedValue({ kind: 'linked', redirect: '/settings/security?google=linked', cookies: [] });
    expect((await googleBack()).location).toBe('/settings/security?google=linked');
    core.finishGoogle.mockResolvedValue({ kind: 'linked', redirect: '//evil.example', cookies: [] });
    expect((await googleBack()).location).toBe('/');
  });

  test('a cancelled or refused trip, and a Google address with no account while sign-up is paused, land on the Google page', async () => {
    core.finishGoogle.mockResolvedValue({ kind: 'refused', reason: 'google.cancelled', redirect: null, invite: null, cookies: [] });
    expect((await googleBack('state=s&error=access_denied')).location).toBe('/auth/google?error=google.cancelled');
    // The trip's redirect and invite come back with the refusal, the redirect only when it stays on the site.
    core.finishGoogle.mockResolvedValue({
      kind: 'refused',
      reason: 'google.linked_elsewhere',
      redirect: '/c/lanterns',
      invite: 'PB-7K2Q-XM4D',
      cookies: [],
    });
    expect((await googleBack()).location).toBe('/auth/google?error=google.linked_elsewhere&redirect=%2Fc%2Flanterns&invite=PB-7K2Q-XM4D');
    core.finishGoogle.mockResolvedValue({
      kind: 'refused',
      reason: 'google.failed',
      redirect: '//evil.example',
      invite: null,
      cookies: [],
    });
    expect((await googleBack()).location).toBe('/auth/google?error=google.failed');
    core.finishGoogle.mockResolvedValue({ kind: 'paused', email: 'ana@example.test', cookies: [] });
    expect((await googleBack()).location).toBe('/auth/google?paused=yes');
    core.finishGoogle.mockResolvedValue({ kind: 'new', redirect: '/c/x', cookies: ['feddit-core.pending_signup=p'] });
    expect(await googleBack()).toEqual({ location: '/auth/finish?redirect=%2Fc%2Fx', cookies: ['feddit-core.pending_signup=p'] });
  });
});
