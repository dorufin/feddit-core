import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { acceptFollow, removeFollow } from '@feddit-core/core/follows/follow';
import { db } from '@feddit-core/core/db/read';
import { actors } from '@feddit-core/core/db/tables/actors';
import { authUser } from '@feddit-core/core/db/tables/auth';
import { follows } from '@feddit-core/core/db/tables/follows';
import { modlog } from '@feddit-core/core/db/tables/moderation';
import { writer } from '@feddit-core/core/db/write';
import { claimLine, readAdd, requestAddAs } from '@feddit-core/core/home/adds';
import { homeAdds } from '@feddit-core/core/home/tables';
import { truncateAll } from '@feddit-core/core/testing/db';
import { admin, grantFor, seedAdmin, seedCommunityRemoval } from '@feddit-core/core/testing/seed-az';
import {
  actorDocument,
  nodeInfoRoutes,
  rsaKeys,
  seedLocalInstance,
  stubFetch,
  webfingerAnswer,
} from '@feddit-core/core/testing/seed-fed-a';
import { homeIds, seedSiteAccount } from '@feddit-core/core/testing/seed-home';
import { seedSetting } from '@feddit-core/core/testing/seed-a';
import { localUser, seedActor, seedInstance } from '@feddit-core/core/testing/seed';
import { systemPrincipal } from '@feddit-core/core/authz/system';
import { localActorForPath, localDocument } from '../actors/serve.ts';
import { forgetNodeInfoFailures } from '../nodeinfo/client.ts';
import { nodeInfo } from '../nodeinfo/serve.ts';
import { addDue } from './run.ts';

// A list of addresses against a Lemmy that serves communities and people: what each line comes to, the
// join it leaves, and a list that carries on after its worker stopped.

const { publicKeyPem } = rsaKeys();
const minute = 60_000;

/** `host` serving these communities and people, by WebFinger and their own documents. */
const serves = (host: string, groups: string[], people: string[] = []): Parameters<typeof stubFetch>[0] => ({
  ...nodeInfoRoutes(host, 'lemmy', '0.19.21'),
  ...Object.fromEntries(
    [...groups.map((name) => ({ name, kind: 'Group' as const })), ...people.map((name) => ({ name, kind: 'Person' as const }))].flatMap(
      ({ name, kind }) => {
        const body = actorDocument(host, name, { kind, publicKeyPem });
        const finger = webfingerAnswer(`acct:${name}@${host}`, [{ href: body.id, type: kind }]);
        return [
          [body.id, { body }],
          [
            `https://${host}/.well-known/webfinger?resource=${encodeURIComponent(`acct:${name}@${host}`)}`,
            { type: 'application/jrd+json', body: finger },
          ],
        ];
      },
    ),
  ),
});

beforeEach(async () => {
  await truncateAll();
  forgetNodeInfoFailures();
});

async function world() {
  const { instance: local } = await seedLocalInstance('home.test');
  const avery = await seedAdmin(local, 'Avery');
  const site = await seedSiteAccount(avery.id);
  return { local, avery, site, as: admin(avery.id) };
}
type World = Awaited<ReturnType<typeof world>>;

const add = async ({ as }: World, ...lines: string[]) => {
  const asked = await requestAddAs(as, lines.join('\n'));
  if (!asked.ok) throw new Error(asked.reason);
  return asked.addId;
};
const read = async ({ as }: World, id: string) => {
  const found = await readAdd(as, id);
  if (!found.ok || !found.add) throw new Error('no list');
  return found.add;
};
const states = async (w: World, id: string) =>
  (await read(w, id)).lines.map(({ state, reason }) => (reason ? `${state}: ${reason}` : state));
const siteFollow = async (w: World, name: string) => {
  const [row] = await db()
    .select({ apId: follows.apId, state: follows.state, community: { id: actors.id, apId: actors.apId } })
    .from(follows)
    .innerJoin(actors, eq(actors.id, follows.followeeId))
    .where(and(eq(follows.followerId, w.site.id), eq(actors.name, name)));
  return row;
};

test('a community is looked up, joined by the site and put on Home; its server’s answer then shows', async () => {
  const w = await world();
  const { fetch } = stubFetch(serves('lemmy.test', ['tides', 'bread']));
  const id = await add(w, '- tides@lemmy.test (Tide Pools): 12', 'https://lemmy.test/c/bread');
  expect(await states(w, id)).toEqual(['queued', 'queued']);
  expect(await addDue({ fetch, gapMs: 0 })).toBe(2);
  expect(await read(w, id)).toMatchObject({
    finishedAt: expect.any(String),
    lines: [
      { address: 'tides@lemmy.test', state: 'waiting', community: { handle: 'tides@lemmy.test' } },
      { state: 'waiting', community: { handle: 'bread@lemmy.test' } },
    ],
  });
  expect(await homeIds()).toHaveLength(2);

  // Tides accepts; bread refuses, which ends its follow.
  const [tides, bread] = [(await siteFollow(w, 'tides'))!, (await siteFollow(w, 'bread'))!];
  const remote = (actorId: string) => ({ kind: 'remote', actorId, announcedBy: null }) as const;
  await acceptFollow(await grantFor('follow.accept', remote(tides.community.id), { followApId: tides.apId!, followerApId: w.site.apId }));
  await removeFollow(
    await grantFor('follow.remove', remote(bread.community.id), {
      followerId: w.site.id,
      followeeId: bread.community.id,
      apId: bread.apId,
    }),
  );
  expect(await states(w, id)).toEqual(['joined', 'failed: home.join_refused']);
  // One row for the list and one for each community, for admins only.
  const log = await db().select({ action: modlog.action, public: modlog.public, actor: modlog.actorId }).from(modlog);
  expect(log.filter(({ action }) => action !== 'home.account_create').toSorted((a, b) => a.action.localeCompare(b.action))).toEqual([
    { action: 'home.add', public: false, actor: w.avery.id },
    { action: 'home.put', public: false, actor: w.avery.id },
    { action: 'home.put', public: false, actor: w.avery.id },
  ]);
});

test('what else a line comes to: there already, not found, no community, removed, refused, and no address', async () => {
  const w = await world();
  const lemmy = await seedInstance('lemmy.test', false);
  await seedActor(w.local, 'Group', 'town');
  const cut = await seedActor(lemmy, 'Group', 'cut', { apId: 'https://lemmy.test/c/cut' });
  await seedCommunityRemoval(cut);
  const { fetch, requests } = stubFetch({
    ...serves('lemmy.test', ['tides'], ['kim']),
    'https://lemmy.test/c/gone': { status: 410 },
  });
  await add(w, '!tides@lemmy.test');
  await addDue({ fetch, gapMs: 0 });
  const id = await add(
    w,
    'tides@lemmy.test',
    'https://home.test/c/town',
    'nothing@lemmy.test',
    'https://lemmy.test/c/gone',
    '@kim@lemmy.test',
    'https://lemmy.test/u/kim',
    'cut@lemmy.test',
    'https://home.test/c/cut@lemmy.test',
    'My favourites:',
  );
  const before = requests.length;
  await addDue({ fetch, gapMs: 0 });
  expect(await states(w, id)).toEqual([
    'already',
    'already',
    'not_found',
    'not_found',
    'not_community',
    'not_community',
    'removed',
    'removed',
    'failed: home.address_invalid',
  ]);
  expect(requests.slice(before).some(({ url }) => url.includes('cut'))).toBe(false);
});

test('a server that does not answer is asked three times over eleven minutes, while the others go on', async () => {
  const w = await world();
  const up = stubFetch(serves('up.test', ['tides']));
  let asked = 0;
  const fetch: typeof up.fetch = async (url, init) => {
    if (new URL(url).host !== 'down.test') return up.fetch(url, init);
    asked += 1;
    throw new Error('connect ETIMEDOUT');
  };
  const id = await add(w, 'bread@down.test', 'tides@up.test');
  const start = Date.now();
  const at = (ms: number) => addDue({ fetch, gapMs: 0, now: () => new Date(start + ms) });
  await at(1000);
  expect(await states(w, id)).toEqual(['queued: peer.unreachable', 'waiting']);
  expect((await read(w, id)).finishedAt).toBeNull();
  expect(await at(0.5 * minute)).toBe(0);
  expect(await at(2 * minute)).toBe(1);
  expect(await states(w, id)).toEqual(['queued: peer.unreachable', 'waiting']);
  expect(await at(13 * minute)).toBe(1);
  expect(await states(w, id)).toEqual(['failed: peer.unreachable', 'waiting']);
  expect((await read(w, id)).finishedAt).not.toBeNull();
  expect(asked).toBe(3);
});

test('a server so slow that a lookup runs out of its 15 seconds is asked three times, as one that does not answer', async () => {
  const w = await world();
  const peer = stubFetch(serves('slow.test', ['tides']));
  const real = Date.now.bind(Date);
  const start = real();
  // Each answer takes 16 seconds of the clock, so the lookup's second request is refused.
  let passed = 0;
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => real() + passed);
  try {
    const id = await add(w, 'tides@slow.test');
    const fetch: typeof peer.fetch = async (url, init) => {
      passed += 16_000;
      return peer.fetch(url, init);
    };
    for (const [minutes, state] of [
      [1, 'queued'],
      [3, 'queued'],
      [14, 'failed'],
    ] as const) {
      await addDue({ fetch, gapMs: 0, now: () => new Date(start + minutes * minute) });
      expect(await states(w, id)).toEqual([`${state}: peer.unreachable`]);
    }
    expect(peer.requests).toHaveLength(3);
  } finally {
    clock.mockRestore();
  }
});

describe('carrying on', () => {
  test('one claim takes one line, whatever plan the database picks for it', async () => {
    const w = await world();
    // A short table: last counted with one list in it, the planner looks for the next line once for each line there is.
    await add(w, 'a@one.test');
    await writer().execute('vacuum analyze home_add_lines, home_adds');
    await writer().delete(homeAdds);
    const id = await add(w, 'tides@lemmy.test', 'bread@lemmy.test', 'moss@lemmy.test');
    const claim = await grantFor('home.add_claim', await systemPrincipal(db(), 'scheduled'), {});
    expect(await claimLine(claim, { now: new Date() })).toMatchObject({ address: 'tides@lemmy.test' });
    expect(await states(w, id)).toEqual(['looking', 'queued', 'queued']);
  });

  test('a worker that stops puts its line back; one that died leaves it to the next when its lease runs out', async () => {
    const w = await world();
    const { fetch } = stubFetch(serves('lemmy.test', ['tides', 'bread']));
    const id = await add(w, 'tides@lemmy.test', 'bread@lemmy.test');
    const stop = new AbortController();
    await addDue({
      gapMs: 0,
      signal: stop.signal,
      fetch: async () => {
        stop.abort();
        throw new Error('the socket closed');
      },
    });
    expect(await states(w, id)).toEqual(['queued', 'queued']);

    // Killed with the first line in hand: its server's other line waits too, one at a time.
    const claim = await grantFor('home.add_claim', await systemPrincipal(db(), 'scheduled'), {});
    expect(await claimLine(claim, { now: new Date() })).toMatchObject({ address: 'tides@lemmy.test', attempts: 1 });
    expect(await states(w, id)).toEqual(['looking', 'queued']);
    expect(await addDue({ fetch, gapMs: 0 })).toBe(0);
    expect(await addDue({ fetch, gapMs: 0, now: () => new Date(Date.now() + 3 * minute) })).toBe(2);
    expect(await states(w, id)).toEqual(['waiting', 'waiting']);
  });

  test('a line whose workers all died is given up at the fourth claim, with no request', async () => {
    const w = await world();
    const { fetch, requests } = stubFetch(serves('lemmy.test', ['tides']));
    const id = await add(w, 'tides@lemmy.test');
    const start = Date.now();
    const at = (n: number) => new Date(start + n * 3 * minute);
    const claim = await grantFor('home.add_claim', await systemPrincipal(db(), 'scheduled'), {});
    for (const attempts of [1, 2, 3]) expect(await claimLine(claim, { now: at(attempts) })).toMatchObject({ attempts });
    expect(await addDue({ fetch, gapMs: 0, now: () => at(4) })).toBe(1);
    expect(await states(w, id)).toEqual(['failed: home.add_stopped']);
    expect((await read(w, id)).finishedAt).not.toBeNull();
    expect(requests).toEqual([]);
  });

  test('a stop during the third attempt puts the line back too', async () => {
    const w = await world();
    const id = await add(w, 'tides@lemmy.test');
    const start = Date.now();
    const stop = new AbortController();
    const down = async () => {
      throw new Error('connect ETIMEDOUT');
    };
    const at = (minutes: number) => () => new Date(start + minutes * minute);
    await addDue({ fetch: down, gapMs: 0, now: at(1) });
    await addDue({ fetch: down, gapMs: 0, now: at(3) });
    const stopping = async () => {
      stop.abort();
      return down();
    };
    expect(await addDue({ fetch: stopping, gapMs: 0, now: at(14), signal: stop.signal })).toBe(1);
    expect(await states(w, id)).toEqual(['queued']);
    const { fetch } = stubFetch(serves('lemmy.test', ['tides']));
    await addDue({ fetch, gapMs: 0, now: at(15) });
    expect(await states(w, id)).toEqual(['waiting']);
  });

  test('a second list is added while the first runs, one request at a time for a server and several servers at once', async () => {
    const w = await world();
    const peer = stubFetch({ ...serves('one.test', ['a', 'b', 'c']), ...serves('two.test', ['d']) });
    const busy = new Map<string, number>();
    let together = 0;
    const fetch: typeof peer.fetch = async (url, init) => {
      const { host } = new URL(url);
      busy.set(host, (busy.get(host) ?? 0) + 1);
      expect(busy.get(host)).toBe(1);
      together = Math.max(together, [...busy.values()].filter(Boolean).length);
      await new Promise((resolve) => setTimeout(resolve, 15));
      busy.set(host, busy.get(host)! - 1);
      return peer.fetch(url, init);
    };
    const first = await add(w, 'a@one.test', 'b@one.test', 'd@two.test');
    const running = addDue({ fetch, gapMs: 0 });
    const second = await add(w, 'c@one.test', 'a@one.test');
    await Promise.all([running, addDue({ fetch, gapMs: 0 })]);
    await addDue({ fetch, gapMs: 0 });
    expect(await states(w, first)).toEqual(['waiting', 'waiting', 'waiting']);
    expect(await states(w, second)).toEqual(['waiting', 'already']);
    expect(together).toBe(2);
  });

  test('nothing is asked while federation is off, and the list goes on when it is back', async () => {
    const w = await world();
    const { fetch, requests } = stubFetch(serves('lemmy.test', ['tides']));
    const id = await add(w, 'tides@lemmy.test');
    await seedSetting('delivery.enabled', false);
    expect(await addDue({ fetch, gapMs: 0 })).toBe(0);
    expect(requests).toEqual([]);
    await seedSetting('delivery.enabled', true);
    await addDue({ fetch, gapMs: 0 });
    expect(await states(w, id)).toEqual(['waiting']);
  });

  test('the list stops with the rights of the admin who asked', async () => {
    const w = await world();
    const { fetch } = stubFetch(serves('lemmy.test', ['tides']));
    const id = await add(w, 'tides@lemmy.test');
    const other = await seedAdmin(w.local, 'Other');
    await writer().update(authUser).set({ role: 'user' }).where(eq(authUser.id, w.avery.userId!));
    await addDue({ fetch, gapMs: 0 });
    expect(await states({ ...w, as: admin(other.id) }, id)).toEqual(['failed: auth.admin_required']);
    expect(await homeIds()).toEqual([]);
  });
});

test('asking: admins only, once the site has its account, for 1 to 500 addresses; a list is gone a week after it ended', async () => {
  const { instance: local } = await seedLocalInstance('home.test');
  const avery = await seedAdmin(local, 'Avery');
  const as = admin(avery.id);
  expect(await requestAddAs(as, 'tides@lemmy.test')).toEqual({ ok: false, reason: 'site_account.missing' });
  await seedSiteAccount(avery.id);
  expect(await requestAddAs(localUser(avery.id), 'tides@lemmy.test')).toEqual({ ok: false, reason: 'auth.admin_required' });
  expect(await requestAddAs(as, ' \n')).toEqual({ ok: false, reason: 'home.list_empty' });
  const many = (count: number) => Array.from({ length: count }, (_, n) => `c${n}@lemmy.test`).join('\n');
  expect(await requestAddAs(as, many(501))).toEqual({ ok: false, reason: 'home.list_too_long' });
  expect(await requestAddAs(as, many(500))).toMatchObject({ ok: true });
  const done = await requestAddAs(as, 'no address');
  if (!done.ok) throw new Error(done.reason);
  expect(await readAdd(as, done.addId)).toMatchObject({ add: { finishedAt: expect.any(String), lines: [{ state: 'failed' }] } });
  await writer()
    .update(homeAdds)
    .set({ finishedAt: new Date(Date.now() - 8 * 24 * 60 * minute) })
    .where(eq(homeAdds.id, done.addId));
  expect(await readAdd(as, done.addId)).toEqual({ ok: true, add: null });
});

test('to other servers the site account is an ordinary person with a key, and NodeInfo does not count it', async () => {
  const w = await world();
  const users = async () => (await nodeInfo(db(), '2.1')).usage.users.total;
  const path = new URL(w.site.apId).pathname;
  const served = await localDocument(db(), 'https://home.test', path);
  expect(served).toMatchObject({
    status: 200,
    json: {
      type: 'Person',
      id: w.site.apId,
      preferredUsername: 'site',
      publicKey: { owner: w.site.apId, publicKeyPem: expect.any(String) },
    },
  });
  expect((await localActorForPath(db(), 'https://home.test', '/u/site'))?.id).toBe(w.site.id);
  // Avery alone.
  expect(await users()).toBe(1);
});
