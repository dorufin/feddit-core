import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { removeCommunityAs, restoreCommunityAs } from '../communities/removal.ts';
import { db } from '../db/read.ts';
import { authUser } from '../db/tables/auth.ts';
import { modlog } from '../db/tables/moderation.ts';
import { follows } from '../db/tables/follows.ts';
import { writer } from '../db/write.ts';
import { peerControls } from '../peers/tables.ts';
import { truncateAll } from '../testing/db.ts';
import { admin, outboxEvents, seedAdmin, seedBan, seedCommunityRemoval, seedPost } from '../testing/seed-az.ts';
import { seedFollow } from '../testing/seed-c1.ts';
import { homeIds, seedOnHome, seedSiteAccount } from '../testing/seed-home.ts';
import { localUser, seedActor, seedInstance } from '../testing/seed.ts';
import { countAdminCommunities, pageAdminCommunities, type CommunityPosition, type CommunityShow } from './read.ts';
import { joinAgainAs, putOnHomeAs, takeOffHomeAs } from './service.ts';

beforeEach(truncateAll);

async function world() {
  const local = await seedInstance('feddit.test');
  const lemmy = await seedInstance('lemmy.test', false);
  const group = (name: string, instance = lemmy, extra = {}) => seedActor(instance, 'Group', name, extra);
  return {
    local,
    lemmy,
    avery: await seedAdmin(local, 'Avery'),
    kim: await seedActor(local, 'Person', 'kim'),
    lee: await seedActor(local, 'Person', 'lee'),
    author: await seedActor(lemmy, 'Person', 'author'),
    town: await group('town', local, { displayName: 'Town Hall' }),
    tides: await group('tides', lemmy, { displayName: 'Tide Pools' }),
    bread: await group('bread'),
    gone: await group('gone', lemmy, { deletedAt: new Date() }),
  };
}

const siteFollow = (site: string, community: string) =>
  db()
    .select({ state: follows.state })
    .from(follows)
    .where(and(eq(follows.followerId, site), eq(follows.followeeId, community)));

describe('on and off Home', () => {
  test('putting on a community nobody here joined has the site ask to join it; off keeps the join; each is logged for admins', async () => {
    const w = await world();
    const site = await seedSiteAccount(w.avery.id);
    const as = admin(w.avery.id);
    expect(await putOnHomeAs(as, w.tides.id)).toEqual({ ok: true, changed: true });
    expect(await homeIds()).toEqual([w.tides.id]);
    expect(await siteFollow(site.id, w.tides.id)).toEqual([{ state: 'pending' }]);
    expect((await outboxEvents()).map((event) => (event as { type: string }).type)).toEqual(
      expect.arrayContaining(['follow.requested', 'home.changed']),
    );
    expect(await putOnHomeAs(as, w.tides.id)).toEqual({ ok: true, changed: false });
    expect(await takeOffHomeAs(as, w.tides.id)).toEqual({ ok: true, changed: true });
    expect(await takeOffHomeAs(as, w.tides.id)).toEqual({ ok: true, changed: false });
    expect(await homeIds()).toEqual([]);
    expect(await siteFollow(site.id, w.tides.id)).toEqual([{ state: 'pending' }]);
    const log = await db()
      .select({ action: modlog.action, target: modlog.targetActorId, community: modlog.communityId, public: modlog.public })
      .from(modlog)
      .where(eq(modlog.targetActorId, w.tides.id))
      .orderBy(modlog.createdAt);
    expect(log).toEqual([
      { action: 'home.put', target: w.tides.id, community: null, public: false },
      { action: 'home.remove', target: w.tides.id, community: null, public: false },
    ]);
  });

  test('the site joins one a member has joined, and one that is on Home already; without its account nothing goes on', async () => {
    const w = await world();
    const as = admin(w.avery.id);
    await seedFollow(w.kim, w.tides);
    expect(await putOnHomeAs(as, w.tides.id)).toEqual({ ok: false, reason: 'site_account.missing' });
    expect(await homeIds()).toEqual([]);
    const site = await seedSiteAccount(w.avery.id);
    expect(await putOnHomeAs(as, w.tides.id)).toEqual({ ok: true, changed: true });
    expect(await siteFollow(site.id, w.tides.id)).toEqual([{ state: 'pending' }]);
    await seedOnHome(w.bread);
    expect(await putOnHomeAs(as, w.bread.id)).toEqual({ ok: true, changed: false });
    expect(await siteFollow(site.id, w.bread.id)).toEqual([{ state: 'pending' }]);
  });

  test('asking to join again sends a new request in place of the old, answered or not, and tells its server of no leaving', async () => {
    const w = await world();
    const as = admin(w.avery.id);
    await seedOnHome(w.tides);
    expect(await joinAgainAs(as, w.tides.id)).toEqual({ ok: false, reason: 'site_account.missing' });
    const site = await seedSiteAccount(w.avery.id);
    const joined = () => db().select({ apId: follows.apId, state: follows.state }).from(follows).where(eq(follows.followerId, site.id));
    const types = async () => {
      const events = (await outboxEvents()) as { type: string; apId?: string }[];
      return events.filter(({ type }) => type.startsWith('follow.')).map(({ type, apId }) => [type, apId]);
    };

    // None at all: there is nothing to end.
    expect(await joinAgainAs(as, w.tides.id)).toEqual({ ok: true });
    const [first] = await joined();
    expect(first).toMatchObject({ state: 'pending' });
    expect(await types()).toEqual([['follow.requested', first!.apId]]);

    // Never answered.
    expect(await joinAgainAs(as, w.tides.id)).toEqual({ ok: true });
    const [second] = await joined();
    expect(second).toMatchObject({ state: 'pending' });
    expect(second!.apId).not.toBe(first!.apId);

    // Accepted, and forgotten there since.
    await writer().update(follows).set({ state: 'accepted', acceptedAt: new Date() }).where(eq(follows.followerId, site.id));
    expect(await joinAgainAs(as, w.tides.id)).toEqual({ ok: true });
    const [third, more] = await joined();
    expect(third).toMatchObject({ state: 'pending' });
    expect(more).toBeUndefined();
    expect(await types()).toEqual([
      ['follow.requested', first!.apId],
      ['follow.requested', second!.apId],
      ['follow.requested', third!.apId],
    ]);
    expect(new Set([first, second, third].map((row) => row!.apId)).size).toBe(3);
    const log = await db()
      .select({ target: modlog.targetActorId, public: modlog.public })
      .from(modlog)
      .where(eq(modlog.action, 'home.join'));
    expect(log).toEqual(Array(3).fill({ target: w.tides.id, public: false }));

    expect(await joinAgainAs(as, w.bread.id)).toEqual({ ok: false, reason: 'home.not_on_home' });
    expect(await joinAgainAs(as, w.town.id)).toEqual({ ok: false, reason: 'home.always' });
    expect(await joinAgainAs(localUser(w.kim.id), w.tides.id)).toEqual({ ok: false, reason: 'auth.admin_required' });
    await seedBan(w.tides, site);
    expect(await joinAgainAs(as, w.tides.id)).toEqual({ ok: false, reason: 'community.banned' });
    expect(await joined()).toEqual([third]);
    await writer().update(authUser).set({ twoFactorEnabled: false });
    expect(await joinAgainAs(as, w.tides.id)).toEqual({ ok: false, reason: 'admin.two_factor_required' });
  });

  test('refused: one on this site, a removed or deleted one, one on a blocked server, none at all, and anyone but an admin', async () => {
    const w = await world();
    await seedSiteAccount(w.avery.id);
    const as = admin(w.avery.id);
    await seedCommunityRemoval(w.bread);
    expect(await putOnHomeAs(as, w.town.id)).toEqual({ ok: false, reason: 'home.always' });
    expect(await takeOffHomeAs(as, w.town.id)).toEqual({ ok: false, reason: 'home.always' });
    expect(await putOnHomeAs(as, w.bread.id)).toEqual({ ok: false, reason: 'community.removed' });
    expect(await putOnHomeAs(as, w.gone.id)).toEqual({ ok: false, reason: 'community.deleted' });
    expect(await putOnHomeAs(as, w.kim.id)).toEqual({ ok: false, reason: 'target.not_found' });
    expect(await putOnHomeAs(localUser(w.kim.id), w.tides.id)).toEqual({ ok: false, reason: 'auth.admin_required' });
    await writer().insert(peerControls).values({ instanceId: w.lemmy.id, blocked: true });
    expect(await putOnHomeAs(as, w.tides.id)).toEqual({ ok: false, reason: 'instance.blocked' });
    await writer().update(authUser).set({ twoFactorEnabled: false });
    expect(await putOnHomeAs(as, w.tides.id)).toEqual({ ok: false, reason: 'admin.two_factor_required' });
  });
});

describe('the admins’ list', () => {
  const list = async (as: string, page: { q?: string; show?: CommunityShow } = {}, limit = 25) => {
    const read = await pageAdminCommunities(admin(as), { ...page, limit });
    if (!read.ok) throw new Error(read.reason);
    return read;
  };
  const names = ({ communities }: Awaited<ReturnType<typeof list>>) => communities.map(({ actor }) => actor.name);

  test('most members first, with Home, the site’s join and the last live post; the site is no member', async () => {
    const w = await world();
    const site = await seedSiteAccount(w.avery.id);
    await seedFollow(w.kim, w.tides);
    await seedFollow(w.lee, w.tides);
    await seedFollow(w.author, w.town);
    await seedFollow(w.kim, w.town);
    await seedFollow({ id: site.id }, w.bread);
    const at = new Date('2026-12-01T10:00:00.000Z');
    await seedPost(w.lemmy, w.tides, w.author, { publishedAt: at });
    await seedPost(w.lemmy, w.tides, w.author, { publishedAt: new Date('2026-12-02T10:00:00.000Z'), removedAt: new Date() });
    await putOnHomeAs(admin(w.avery.id), w.tides.id);
    const { communities, counts } = await list(w.avery.id);
    expect(communities.map(({ actor, askedAt: _asked, iconUrl: _icon, ...row }) => ({ name: actor.handle, ...row }))).toEqual([
      {
        name: 'tides@lemmy.test',
        onHome: true,
        members: 2,
        lastPostAt: at.toISOString(),
        joinedBySite: 'waiting',
        removed: false,
        removal: null,
      },
      { name: 'town', onHome: true, members: 1, lastPostAt: null, joinedBySite: 'no', removed: false, removal: null },
      { name: 'bread@lemmy.test', onHome: false, members: 0, lastPostAt: null, joinedBySite: 'yes', removed: false, removal: null },
    ]);
    expect(counts).toEqual({ all: 3, home: 2, off: 1, removed: 0, local: 1 });
  });

  test('the shows part the communities, a search is a name, a title or a handle, and pages follow on', async () => {
    const w = await world();
    await seedSiteAccount(w.avery.id);
    await putOnHomeAs(admin(w.avery.id), w.tides.id);
    const cut = await seedActor(w.lemmy, 'Group', 'cut');
    await seedCommunityRemoval(cut);
    const as = w.avery.id;
    expect(names(await list(as))).toEqual(['bread', 'tides', 'town']);
    expect(names(await list(as, { show: 'home' }))).toEqual(['tides', 'town']);
    expect(names(await list(as, { show: 'off' }))).toEqual(['bread']);
    expect(names(await list(as, { show: 'removed' }))).toEqual(['cut']);
    const waiting = (await list(as, { q: '!tides@lem' })).communities;
    expect(waiting).toMatchObject([{ actor: { name: 'tides' }, joinedBySite: 'waiting', askedAt: expect.any(String) }]);
    expect(names(await list(as, { q: 'town hall' }))).toEqual(['town']);
    expect((await list(as, { q: 'lemmy.test' })).counts).toEqual({ all: 2, home: 1, off: 1, removed: 1, local: 0 });
    expect(await countAdminCommunities(admin(as))).toEqual({ ok: true, counts: { all: 3, home: 2, off: 1, removed: 1, local: 1 } });
    expect(await countAdminCommunities(localUser(w.kim.id))).toEqual({ ok: false, reason: 'auth.admin_required' });
    expect(await removeCommunityAs(admin(as), w.bread.id, { reason: 'Scams' })).toMatchObject({ ok: true });
    const gone = (await list(as, { show: 'removed' })).communities;
    expect(gone.map(({ actor, removal }) => [actor.name, removal])).toEqual([
      ['bread', { reason: 'Scams', by: 'Avery', at: expect.any(String) }],
      ['cut', { reason: null, by: null, at: expect.any(String) }],
    ]);
    expect(await restoreCommunityAs(admin(as), w.bread.id)).toMatchObject({ ok: true });
    expect(names(await list(as, { q: '%' }))).toEqual([]);

    await seedFollow(w.kim, w.town);
    const seen: string[] = [];
    let after: CommunityPosition | null = null;
    do {
      const page = await pageAdminCommunities(admin(as), { after, limit: 1 });
      expect(page.ok && page.counts === null).toBe(after !== null);
      const [row, more] = page.ok ? page.communities : [];
      seen.push(row!.actor.name);
      after = more ? { members: row!.members, id: row!.actor.id } : null;
    } while (after);
    expect(seen).toEqual(['town', 'bread', 'tides']);
    expect(await pageAdminCommunities(localUser(w.kim.id), { limit: 1 })).toEqual({ ok: false, reason: 'auth.admin_required' });
  });
});
