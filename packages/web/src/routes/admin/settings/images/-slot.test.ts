import type { CurrentSession } from '@feddit-core/core/identity/session';
import { siteImageMaxBytes, siteImageSlots } from '@feddit-core/schema/site-images';
import { beforeEach, expect, test, vi } from 'vitest';

// POST /admin/settings/images/<slot>: who is asked before anything is read, how much is read, what core is called with and
// how its answer comes back. Core is stubbed: which pictures a slot takes is its own (core settings/site-images.test.ts).

const origin = 'https://feddit.test';
const core = vi.hoisted(() => ({ authorize: vi.fn(), setSiteImageAs: vi.fn(), clearSiteImageAs: vi.fn() }));
vi.mock('@feddit-core/core/authz/authorize', async (original) => ({ ...(await original<object>()), authorize: core.authorize }));
vi.mock('@feddit-core/core/settings/site-images', async (original) => ({
  ...(await original<object>()),
  setSiteImageAs: core.setSiteImageAs,
  clearSiteImageAs: core.clearSiteImageAs,
}));
const signedIn = vi.hoisted(() => ({ session: null as CurrentSession | null }));
vi.mock('../../../../server/auth.ts', async (original) => {
  const real = await original<typeof import('../../../../server/auth.ts')>();
  return { ...real, formSession: async (request: Request) => real.withSession(request, signedIn.session) };
});
const { Route } = await import('./$slot.ts');

const actorId = '019a0000-0000-7000-8000-0000000000a2';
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
    sessionId: '019a0000-0000-7000-8000-0000000000a3',
    email: 'mira@example.test',
    role: 'admin',
    sessionCreatedAt: new Date(),
    setCookies: ['kept=1'],
  };
  core.authorize.mockReset().mockResolvedValue({ ok: true, grant: {} });
  core.setSiteImageAs.mockReset().mockResolvedValue({ ok: true, changed: true });
  core.clearSiteImageAs.mockReset().mockResolvedValue({ ok: true, changed: true });
});

type Handler = (context: { request: Request; params: { slot: string } }) => Promise<Response>;
function post(slot: string, body: BodyInit, { json = false, headers = {} }: { json?: boolean; headers?: Record<string, string> } = {}) {
  const handlers = Route.options.server?.handlers;
  const handler = typeof handlers === 'object' && handlers && 'POST' in handlers ? handlers.POST : undefined;
  if (typeof handler !== 'function') throw new Error('the route has no POST handler');
  const init = {
    method: 'POST',
    body,
    duplex: 'half',
    headers: { host: 'feddit.test', origin, ...(json && { accept: 'application/json' }), ...headers },
  };
  return (handler as Handler)({ request: new Request(`${origin}/admin/settings/images/${slot}`, init), params: { slot } });
}
const withPicture = (bytes: number) => {
  const form = new FormData();
  form.set('picture', new File([new Uint8Array(bytes).fill(7)], 'logo.png', { type: 'image/png' }));
  return form;
};
/** A body of `chunks` 64 KB pieces that says nothing of its length, and how many of them were read. */
function counted(chunks: number) {
  const read = { chunks: 0 };
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (read.chunks === chunks) return controller.close();
        read.chunks++;
        controller.enqueue(new Uint8Array(64 * 1024));
      },
    },
    { highWaterMark: 0 },
  );
  return { body, read };
}

test.each(siteImageSlots)('a picture for %s reaches core as sent, and the page comes back at its field', async (slot) => {
  const answer = await post(slot, withPicture(2000));
  expect([answer.status, answer.headers.get('location')]).toEqual([303, `/admin/settings?saved=${slot}#image-${slot}`]);
  expect(answer.headers.getSetCookie()).toEqual(['kept=1']);
  const principal = { kind: 'local', actorId, siteRole: 'admin' };
  expect(core.setSiteImageAs).toHaveBeenCalledWith(principal, slot, new Uint8Array(2000).fill(7));
  expect(await (await post(slot, withPicture(siteImageMaxBytes), { json: true })).json()).toEqual({ ok: true });

  const remove = new FormData();
  remove.set('intent', 'remove');
  expect(await (await post(slot, remove, { json: true })).json()).toEqual({ ok: true });
  expect(core.clearSiteImageAs).toHaveBeenCalledWith(principal, slot);
  expect(core.setSiteImageAs).toHaveBeenCalledTimes(2);
});

test('nobody but an admin has a file read: the refusal comes first', async () => {
  core.authorize.mockResolvedValue({ ok: false, reason: 'admin.two_factor_required' });
  const { body, read } = counted(4);
  const refused = await post('logo', body, { json: true });
  expect([refused.status, await refused.json()]).toEqual([400, { error: 'admin.two_factor_required' }]);
  signedIn.session = null;
  const visitor = await post('logo', body);
  expect(visitor.headers.get('location')).toBe('/auth/sign-in?redirect=%2Fadmin%2Fsettings');
  expect((await post('logo', withPicture(10), { headers: { origin: 'https://elsewhere.test' } })).status).toBe(403);
  expect((await post('banner', withPicture(10))).status).toBe(404);
  expect(read.chunks).toBe(0);
  expect(core.setSiteImageAs).not.toHaveBeenCalled();
});

test('a body over the limit is dropped there, whether or not it says its length', async () => {
  const { body, read } = counted(200);
  expect(await (await post('favicon', body, { json: true })).json()).toEqual({ error: 'site_image.too_large' });
  expect(read.chunks).toBe(17);
  const declared = counted(200);
  const plain = await post('favicon', declared.body, { headers: { 'content-length': '13107200' } });
  expect(plain.headers.get('location')).toBe('/admin/settings?form=favicon&error=site_image.too_large#image-favicon');
  expect(declared.read.chunks).toBe(0);
  expect(core.setSiteImageAs).not.toHaveBeenCalled();
});

test("core's refusal comes back to the field, and a post with no file or no form in it never reaches core", async () => {
  core.setSiteImageAs.mockResolvedValue({ ok: false, reason: 'site_image.unsupported_type' });
  const refused = await post('logo_dark', withPicture(10));
  expect(refused.headers.get('location')).toBe('/admin/settings?form=logo_dark&error=site_image.unsupported_type#image-logo_dark');
  core.setSiteImageAs.mockClear();
  expect(await (await post('logo', new FormData(), { json: true })).json()).toEqual({ error: 'form.invalid' });
  expect(await (await post('logo', 'not a form', { json: true })).json()).toEqual({ error: 'form.invalid' });
  expect(core.setSiteImageAs).not.toHaveBeenCalled();
});
