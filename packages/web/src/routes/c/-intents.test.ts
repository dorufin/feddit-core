import { beforeEach, expect, test, vi } from 'vitest';
import { cookieNames } from '@feddit-core/core/site-names';
import { communityPost } from './-intents.ts';

// The handler's own logic, with its session, lookups and the core mutation stubbed.
const declareAgeAs = vi.hoisted(() => vi.fn());
const unfollowAs = vi.hoisted(() => vi.fn());
vi.mock('@feddit-core/core/follows/service', () => ({ followAs: vi.fn(), unfollowAs }));
vi.mock('@feddit-core/core/communities/age', () => ({ declareAgeAs }));
vi.mock('@feddit-core/core/communities/read', () => ({ findCommunityId: async () => '019a0000-0000-7000-8000-000000000001' }));
vi.mock('@feddit-core/core/identity/handles', () => ({ localHandles: async () => ({ origin: 'https://feddit.test' }) }));
vi.mock('../../server/auth.ts', async (original) => ({
  ...(await original<typeof import('../../server/auth.ts')>()),
  formSession: async () => ({ session: { view: { actorId: '019a0000-0000-7000-8000-000000000002', siteRole: 'user' }, setCookies: [] } }),
  ageGateCookie: async () => `${cookieNames().ageGate}=1; Path=/`,
}));

beforeEach(() => {
  declareAgeAs.mockReset();
  declareAgeAs.mockResolvedValue({ ok: false, reason: 'age.under_16' });
});

const declare = (cookie?: string) => {
  const body = new URLSearchParams({ intent: 'declare', day: '1', month: '1', year: '2015', redirect: '/c/adults' });
  const headers = new Headers({ 'content-type': 'application/x-www-form-urlencoded', host: 'feddit.test' });
  if (cookie) headers.set('cookie', cookie);
  return communityPost(new Request('https://feddit.test/c/adults', { method: 'POST', body, headers }), 'adults');
};

test('an under-16 answer sets the 24 hour cookie, and a browser that has it may not declare again', async () => {
  const first = await declare();
  expect([first.status, first.headers.get('location'), first.headers.get('set-cookie')]).toEqual([
    303,
    '/c/adults',
    `${cookieNames().ageGate}=1; Path=/`,
  ]);
  expect(declareAgeAs).toHaveBeenCalledTimes(1);

  declareAgeAs.mockResolvedValue({ ok: true, created: true });
  const retry = await declare(`${cookieNames().ageGate}=1`);
  expect([retry.status, retry.headers.get('location'), retry.headers.get('set-cookie')]).toEqual([303, '/c/adults', null]);
  expect(declareAgeAs).toHaveBeenCalledTimes(1);
});

test('a Leave pressed on a page from before the viewer left goes back without a refusal; any other refusal is said', async () => {
  const leave = async () => {
    const body = new URLSearchParams({ intent: 'unfollow', redirect: '/post/1?sort=new' });
    const headers = { 'content-type': 'application/x-www-form-urlencoded', host: 'feddit.test' };
    const answer = await communityPost(new Request('https://feddit.test/c/news', { method: 'POST', body, headers }), 'news');
    return [answer.status, answer.headers.get('location')];
  };
  unfollowAs.mockResolvedValueOnce({ ok: false, reason: 'target.not_found' });
  expect(await leave()).toEqual([303, '/post/1?sort=new']);
  unfollowAs.mockResolvedValueOnce({ ok: false, reason: 'auth.actor_deleted' });
  expect(await leave()).toEqual([303, '/post/1?sort=new&error=auth.actor_deleted']);
});
