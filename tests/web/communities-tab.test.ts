import { db } from '../../packages/core/src/db/read.ts';
import { modlog } from '../../packages/core/src/db/tables/moderation.ts';
import { writer } from '../../packages/core/src/db/write.ts';
import { readSiteAccount } from '../../packages/core/src/home/account.ts';
import type { CurrentSession } from '../../packages/core/src/identity/session.ts';
import { removeCommunityAs } from '../../packages/core/src/communities/removal.ts';
import { readSetting } from '../../packages/core/src/settings/read.ts';
import { truncateAll } from '../../packages/core/src/testing/db.ts';
import { admin, seedAdmin, seedPost } from '../../packages/core/src/testing/seed-az.ts';
import { seedFollow } from '../../packages/core/src/testing/seed-c1.ts';
import { seedLocalInstance } from '../../packages/core/src/testing/seed-fed-a.ts';
import { homeIds, seedOnHome, seedSiteAccount } from '../../packages/core/src/testing/seed-home.ts';
import { localUser, seedActor, seedInstance } from '../../packages/core/src/testing/seed.ts';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { parseSeen } from '../../packages/web/src/routes/admin/communities/-seen.ts';
import { Search, viewOf, type Show } from '../../packages/web/src/routes/admin/communities/-shared.ts';

// The admins' Communities tab (packages/web routes/admin/communities): its reads and posts against the database. Here
// because web itself never imports the database, in its tests either (.dependency-cruiser.cjs, web-no-database).

const signedIn = vi.hoisted(() => ({ session: null as CurrentSession | null }));
const flash = vi.hoisted(() => ({ putFlash: vi.fn() }));
vi.mock('../../packages/core/src/identity/flash.ts', () => flash);
vi.mock('../../packages/web/src/server/auth.ts', async (original) => {
  const real = await original<typeof import('../../packages/web/src/server/auth.ts')>();
  return { ...real, formSession: async (request: Request) => real.withSession(request, signedIn.session) };
});
const { handleCommunitiesPost } = await import('../../packages/web/src/routes/admin/communities/-post.ts');
const { PER_PAGE, readRow, readTab } = await import('../../packages/web/src/routes/admin/communities/-read.ts');

const origin = 'https://feddit.test';
const path = '/admin/communities';

/** A signed-in person's session, an admin's with two-factor unless said otherwise. */
const sessionOf = (actor: { id: string; name: string }, siteRole: 'admin' | 'user' = 'admin', twoFactorEnabled = true) =>
  ({
    view: { userId: actor.id, actorId: actor.id, name: actor.name, displayName: null, siteRole, emailVerified: true, twoFactorEnabled },
    sessionId: 's',
    role: siteRole,
    setCookies: [],
  }) as unknown as CurrentSession;

async function world() {
  const { instance: local } = await seedLocalInstance('feddit.test');
  const lemmy = await seedInstance('lemmy.test', false);
  const avery = await seedAdmin(local, 'avery');
  const kim = await seedActor(local, 'Person', 'kim');
  const town = await seedActor(local, 'Group', 'town', { displayName: 'Town Hall' });
  const tides = await seedActor(lemmy, 'Group', 'tides', { displayName: 'Tide Pools' });
  const bread = await seedActor(lemmy, 'Group', 'bread');
  signedIn.session = sessionOf(avery);
  return { local, lemmy, avery, kim, town, tides, bread, as: admin(avery.id) };
}

function post(fields: Record<string, string>, json = true) {
  const headers = new Headers({ host: 'feddit.test', origin, ...(json && { accept: 'application/json' }) });
  return handleCommunitiesPost(new Request(origin + path, { method: 'POST', headers, body: new URLSearchParams(fields) }));
}
const answer = async (fields: Record<string, string>) =>
  (await post(fields)).json() as Promise<{ ok?: true; redirect?: string; error?: string }>;
const location = async (fields: Record<string, string>) => {
  const response = await post(fields, false);
  expect(response.status).toBe(303);
  return response.headers.get('location');
};

beforeEach(async () => {
  await truncateAll();
  flash.putFlash.mockReset();
});

test('an address holds text whatever it reads as, with no NUL', () => {
  const read = Search({ q: true, after: null, add: 12, error: 'a\u0000b' });
  expect(read).toEqual({ q: 'true', after: 'null', add: '12', error: 'ab' });
  expect(viewOf(Search.assert({ q: null }))).toMatchObject({ show: 'all', q: 'null' });
  expect(Search.allows({ q: ['a'] })).toBe(false);
});

describe('reading', () => {
  const tab = async (as: Parameters<typeof readTab>[0], show: Show = 'all', q = '', after?: string) => {
    const read = await readTab(as, { show, q, after });
    if (!read) throw new Error('refused');
    return read;
  };
  const handles = ({ rows }: Awaited<ReturnType<typeof tab>>) => rows.map(({ handle }) => handle);

  test('each filter and a search, with what each filter holds; a switch is told in every community', async () => {
    const w = await world();
    await seedFollow(w.kim, w.bread);
    await seedOnHome(w.tides);
    await seedPost(w.lemmy, w.bread, w.kim, { publishedAt: new Date(Date.now() - 91 * 86_400_000) });
    const cut = await seedActor(w.lemmy, 'Group', 'cut');
    await removeCommunityAs(w.as, cut.id, { reason: 'Adverts, several an hour.' });

    const all = await tab(w.as);
    expect(all).toMatchObject({
      host: 'feddit.test',
      homeShows: 'everything',
      account: null,
      next: null,
      add: null,
      counts: { all: 3, home: 2, off: 1, removed: 1, local: 1 },
    });
    expect(all.rows).toMatchObject([
      { handle: 'bread@lemmy.test', title: 'bread', initial: 'B', members: 1, onHome: false, quiet: true },
      { handle: 'tides@lemmy.test', title: 'Tide Pools', onHome: true, quiet: false, lastPostAt: null },
      { handle: 'town@feddit.test', local: true, onHome: true },
    ]);
    expect(handles(await tab(w.as, 'home'))).toEqual(['tides@lemmy.test', 'town@feddit.test']);
    expect(handles(await tab(w.as, 'off'))).toEqual(['bread@lemmy.test']);
    expect((await tab(w.as, 'removed')).rows).toMatchObject([
      { handle: 'cut@lemmy.test', removal: { reason: 'Adverts, several an hour.', by: 'avery@feddit.test' } },
    ]);
    const found = await tab(w.as, 'all', 'tide');
    expect(handles(found)).toEqual(['tides@lemmy.test']);
    expect(found).toMatchObject({ counts: { all: 1, home: 1, off: 0, removed: 0 }, totals: { all: 3, off: 1, local: 1 } });
  });

  test('a page follows on from the last row of the one before, and counts nothing', async () => {
    const w = await world();
    for (let n = 0; n < PER_PAGE; n += 1) await seedActor(w.lemmy, 'Group', `c${String(n).padStart(2, '0')}`);
    const first = await tab(w.as);
    expect(first.rows).toHaveLength(PER_PAGE);
    expect(first.counts).toMatchObject({ all: PER_PAGE + 3 });
    const second = await tab(w.as, 'all', '', first.next!);
    expect(second.rows).toHaveLength(3);
    expect(second).toMatchObject({ next: null, counts: null, totals: null });
    expect(new Set([...handles(first), ...handles(second)]).size).toBe(PER_PAGE + 3);
    // An address that names no row is the first page.
    expect(handles(await tab(w.as, 'all', '', 'x.y'))).toEqual(handles(first));
  });

  test('nobody but an admin reads anything', async () => {
    const w = await world();
    const member = localUser(w.kim.id);
    expect(await readTab(member, { show: 'all', q: '' })).toBeNull();
    expect(await readRow(member, w.tides.id)).toBeNull();
  });
});

describe('posting', () => {
  test('what Home shows, one community on and off it, and asking to join again', async () => {
    const w = await world();
    expect(await answer({ intent: 'shows', shows: 'chosen' })).toMatchObject({ ok: true });
    expect(await readSetting('home.shows')).toBe('chosen');
    const put = { intent: 'put', community: w.tides.id };
    expect(await answer(put)).toEqual({ error: 'site_account.missing' });
    await seedSiteAccount(w.avery.id);
    expect(await answer(put)).toMatchObject({ ok: true });
    expect(await homeIds()).toEqual([w.tides.id]);
    expect(await readRow(w.as, w.tides.id)).toMatchObject({ onHome: true, joinedBySite: 'waiting' });
    expect(await answer({ ...put, intent: 'join' })).toMatchObject({ ok: true });
    expect(await answer({ ...put, intent: 'join', community: w.bread.id })).toEqual({ error: 'home.not_on_home' });
    // Without scripts: back to the view it was pressed on, with what was open there closed.
    const back = `${path}?show=home&q=tide&remove=x`;
    expect(await location({ ...put, intent: 'off', back })).toBe(`${path}?show=home&q=tide`);
    expect(await homeIds()).toEqual([]);
    expect(await location({ ...put, community: w.town.id, back })).toBe(`${path}?show=home&q=tide&error=home.always`);
    expect(await location({ ...put, back: 'https://evil.test/admin/communities?x' })).toBe(path);
  });

  test('the first list makes the account that joins, once the list and the name will do', async () => {
    const w = await world();
    const account = async () => {
      const read = await readSiteAccount(w.as);
      return read.ok ? read.account?.name : read.reason;
    };
    const add = { intent: 'add', addresses: '- tides@lemmy.test (Tide Pools): 12\nMy favourites:', account: 'feddit' };
    expect(await answer({ ...add, addresses: 'My favourites:' })).toEqual({ error: 'home.list_empty' });
    const many = Array.from({ length: 501 }, (_, n) => `c${n}@lemmy.test`).join('\n');
    expect(await answer({ ...add, addresses: many })).toEqual({ error: 'home.list_too_long' });
    expect(await answer({ ...add, account: 'not a name' })).toEqual({ error: 'name.invalid' });
    expect(await answer({ ...add, account: 'kim' })).toEqual({ error: 'name.taken' });
    expect(await account()).toBeUndefined();
    expect(flash.putFlash).not.toHaveBeenCalled();

    // Without scripts a refused list comes back to the form, never in the address.
    expect(await location({ ...add, account: 'kim' })).toBe(`${path}?add=1&error=name.taken`);
    expect(flash.putFlash).toHaveBeenCalledWith('s', 'add-communities', JSON.stringify({ addresses: add.addresses, account: 'kim' }));

    const { redirect } = await answer({ ...add, back: `${path}?show=off` });
    expect(await account()).toBe('feddit');
    const job = new URL(redirect!, origin).searchParams.get('job')!;
    expect(redirect).toBe(`${path}?show=off&job=${job}`);
    expect((await readTab(w.as, { show: 'all', q: '' }, job))?.add).toMatchObject({
      total: 2,
      done: 1,
      finishedAt: null,
      lines: [
        { address: 'tides@lemmy.test', state: 'queued' },
        { address: 'My favourites:', state: 'failed', reason: 'home.address_invalid' },
      ],
    });
    // The next list needs no name. An address that names no list shows the newest unfinished one, to any admin.
    const next = new URL((await answer({ intent: 'add', addresses: 'bread@lemmy.test' })).redirect!, origin).searchParams.get('job');
    const shown = async (id?: string, seen?: string, as = w.as) => (await readTab(as, { show: 'all', q: '' }, id, seen))?.add?.id;
    const other = admin((await seedAdmin(w.local, 'other')).id);
    expect(await shown(undefined, undefined, other)).toBe(next);
    expect(await shown()).toBe(next);
    expect(await shown(job)).toBe(job);
    await writer().execute(`update home_adds set finished_at = now() where id = '${next}'`);
    expect(await shown()).toBe(job);
    expect(await shown(next!)).toBe(next);
    // With none running, who asked is shown their newest for a day, until this browser says it has been seen.
    await writer().execute('update home_adds set finished_at = now()');
    expect(await shown()).toBe(next);
    expect(await shown(undefined, undefined, other)).toBeUndefined();
    const done = await post({ intent: 'seen', list: next! }, false);
    expect(done.headers.get('location')).toBe(path);
    const seen = parseSeen(done.headers.get('set-cookie')!.split(';')[0]);
    expect(seen).toBe(next);
    expect(await shown(undefined, seen)).toBeUndefined();
    expect(await shown(next!, seen)).toBe(next);
    await writer().execute(`update home_adds set finished_at = now() - interval '25 hours'`);
    expect(await shown()).toBeUndefined();
  });

  test('refused with nothing written: a member, an admin without two-factor, someone signed out, another site, a form it has not', async () => {
    const w = await world();
    await seedOnHome(w.tides);
    const forms: Record<string, string>[] = [
      { intent: 'shows', shows: 'chosen' },
      { intent: 'put', community: w.bread.id },
      { intent: 'off', community: w.tides.id },
      { intent: 'join', community: w.tides.id },
      { intent: 'add', addresses: 'tides@lemmy.test', account: 'feddit' },
    ];
    signedIn.session = sessionOf(w.kim, 'user');
    for (const form of forms) expect(await answer(form), form.intent).toEqual({ error: 'auth.admin_required' });
    // Their admin role is off for the session, as currentSession has it.
    signedIn.session = sessionOf(w.avery, 'user', false);
    for (const form of forms) expect(await answer(form), form.intent).toEqual({ error: 'auth.admin_required' });
    signedIn.session = null;
    expect(await location(forms[1]!)).toBe(`/auth/sign-in?redirect=${encodeURIComponent(path)}`);
    const other = new Request(origin + path, { method: 'POST', headers: { host: 'feddit.test', origin: 'https://evil.test' }, body: '' });
    expect((await handleCommunitiesPost(other)).status).toBe(403);
    signedIn.session = sessionOf(w.avery);
    for (const form of [{ intent: 'shows', shows: 'some' }, { intent: 'put', community: 'tides' }, {}])
      expect(await answer(form as Record<string, string>)).toEqual({ error: 'target.not_found' });
    expect(await homeIds()).toEqual([w.tides.id]);
    expect(await readSetting('home.shows')).toBe('everything');
    expect(await db().select().from(modlog)).toEqual([]);
  });
});
