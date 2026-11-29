import { expect, test, vi } from 'vitest';

// POST /welcome/hide: a same-site post sets the hide cookie and goes back to `/` (303); a cross-site one is
// refused. Better-auth is stubbed for its cookie attributes, which decide Secure.

const secure = vi.hoisted(() => ({ value: true }));
vi.mock('@feddit-core/core/identity/auth', () => ({
  auth: async () => ({ $context: Promise.resolve({ authCookies: { sessionToken: { attributes: { secure: secure.value } } } }) }),
}));
const { Route } = await import('./hide.ts');

const handlers = Route.options.server?.handlers;
const handlePost = typeof handlers === 'object' && handlers && 'POST' in handlers ? handlers.POST : undefined;
if (typeof handlePost !== 'function') throw new Error('the hide route has no POST handler');
const handle = handlePost;

async function post(origin: string) {
  const request = new Request('https://feddit.test/welcome/hide', { method: 'POST', headers: { origin, host: 'feddit.test' } });
  // Only `request` is read; the router's other context fields do not matter here.
  const answer = await handle({ request } as Parameters<typeof handle>[0]);
  if (!(answer instanceof Response)) throw new Error('the handler did not answer with a Response');
  return answer;
}

test('sets the hide cookie for a year and sends the visitor back to the home page', async () => {
  const answer = await post('https://feddit.test');
  expect([answer.status, answer.headers.get('location')]).toEqual([303, '/']);
  expect(answer.headers.getSetCookie()).toEqual(['feddit_core_welcome=1; Path=/; Max-Age=31536000; SameSite=Lax; Secure']);
});

test('Secure only when the session cookie is', async () => {
  secure.value = false;
  expect((await post('https://feddit.test')).headers.getSetCookie()).toEqual(['feddit_core_welcome=1; Path=/; Max-Age=31536000; SameSite=Lax']);
  secure.value = true;
});

test('a post from another site is refused and sets nothing', async () => {
  const answer = await post('https://evil.example');
  expect(answer.status).toBe(403);
  expect(answer.headers.getSetCookie()).toEqual([]);
});
