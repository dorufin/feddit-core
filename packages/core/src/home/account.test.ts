import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { listAdmins } from '../admins/read.ts';
import { authorize } from '../authz/authorize.ts';
import { systemPrincipal } from '../authz/system.ts';
import { db } from '../db/read.ts';
import { actorKeys, actors } from '../db/tables/actors.ts';
import { modlog } from '../db/tables/moderation.ts';
import { follows } from '../db/tables/follows.ts';
import { writer } from '../db/write.ts';
import { followAs, unfollowAs } from '../follows/service.ts';
import { createAccountAs } from '../identity/create.ts';
import { deleteAccountAs } from '../identity/delete.ts';
import { loginEmail } from '../identity/handles.ts';
import { readProfile } from '../profiles/read.ts';
import { accountCount } from '../registration/settings.ts';
import { truncateAll } from '../testing/db.ts';
import { admin, seedAdmin, seedPost } from '../testing/seed-az.ts';
import { seedSiteAccount } from '../testing/seed-home.ts';
import { localUser, seedActor, seedInstance } from '../testing/seed.ts';
import { createSiteAccountAs, readSiteAccount } from './account.ts';

beforeEach(truncateAll);

async function world() {
  const local = await seedInstance('feddit.test');
  await seedActor(local, 'Application', 'feddit.test', { apId: 'https://feddit.test/' });
  const lemmy = await seedInstance('lemmy.test', false);
  return {
    local,
    lemmy,
    avery: await seedAdmin(local, 'Avery'),
    member: await seedActor(local, 'Person', 'member'),
    town: await seedActor(local, 'Group', 'town'),
    tides: await seedActor(lemmy, 'Group', 'tides', { inboxUrl: 'https://lemmy.test/c/tides/inbox' }),
  };
}

describe('making it', () => {
  test('an admin names it once: a person with keys and no login, a reserved name allowed, logged for admins', async () => {
    const w = await world();
    expect(await readSiteAccount(admin(w.avery.id))).toEqual({ ok: true, account: null });
    const made = await createSiteAccountAs(admin(w.avery.id), 'admin');
    expect(made).toMatchObject({ ok: true, account: { name: 'admin', kind: 'Person', local: true } });
    const { id } = (made as Extract<typeof made, { ok: true }>).account;
    const [row] = await db().select().from(actors).where(eq(actors.id, id));
    expect(row).toMatchObject({ userId: null, deletedAt: null, discoverable: false, indexable: false, inboxUrl: `${row!.apId}/inbox` });
    expect(await db().select().from(actorKeys).where(eq(actorKeys.actorId, id))).toHaveLength(1);
    expect(await db().select({ action: modlog.action, target: modlog.targetActorId, public: modlog.public }).from(modlog)).toEqual([
      { action: 'home.account_create', target: id, public: false },
    ]);
    expect(await createSiteAccountAs(admin(w.avery.id), 'second')).toEqual({ ok: false, reason: 'site_account.exists' });
    expect(await readSiteAccount(admin(w.avery.id))).toMatchObject({ ok: true, account: { id } });
  });

  test('a taken or malformed name, and anyone but an admin, are refused', async () => {
    const w = await world();
    expect(await createSiteAccountAs(admin(w.avery.id), 'Member')).toEqual({ ok: false, reason: 'name.taken' });
    expect(await createSiteAccountAs(admin(w.avery.id), 'town')).toEqual({ ok: false, reason: 'name.taken' });
    expect(await createSiteAccountAs(admin(w.avery.id), 'the site')).toEqual({ ok: false, reason: 'name.invalid' });
    expect(await createSiteAccountAs(localUser(w.member.id), 'site')).toEqual({ ok: false, reason: 'auth.admin_required' });
    expect(await readSiteAccount(localUser(w.member.id))).toEqual({ ok: false, reason: 'auth.admin_required' });
  });

  test('two admins at once make one', async () => {
    const w = await world();
    const results = await Promise.all(['one', 'two'].map((name) => createSiteAccountAs(admin(w.avery.id), name)));
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(results.find(({ ok }) => !ok)).toMatchObject({ reason: 'site_account.exists' });
  });
});

describe('what it is kept from', () => {
  test('it has no login to use, its name is taken, and no count or list of accounts has it', async () => {
    const w = await world();
    const counted = await accountCount(db());
    await seedSiteAccount(w.avery.id, 'site');
    expect(await loginEmail('@site')).toBeNull();
    expect(await createAccountAs(admin(w.avery.id), { name: 'Site', email: 'x@example.test', ageConfirmed: true })).toEqual({
      ok: false,
      reason: 'name.taken',
    });
    expect(await accountCount(db())).toBe(counted);
    const admins = await listAdmins(admin(w.avery.id));
    expect(JSON.stringify(admins)).not.toContain('site');
  });

  test('a ban, a deletion, an admin or moderator role and a notice are refused with its own code', async () => {
    const w = await world();
    const { id } = await seedSiteAccount(w.avery.id);
    const as = admin(w.avery.id);
    const no = { ok: false, reason: 'account.site' };
    expect(await authorize('mod.site_ban', as, { targetActorId: id })).toEqual(no);
    expect(await authorize('mod.ban', as, { communityId: w.tides.id, targetActorId: id })).toEqual(no);
    expect(await deleteAccountAs(as, id, 'a mistake')).toEqual(no);
    expect(await authorize('admin.grant', as, { targetActorId: id })).toEqual(no);
    expect(await authorize('community.set_moderator', as, { communityId: w.town.id, actorId: id, role: 'moderator' })).toEqual(no);
    const system = await systemPrincipal(db(), 'scheduled');
    expect(await authorize('notification.create', system, { recipientId: id, kind: 'follow_accept', refId: w.tides.id })).toEqual(no);
    // The database holds it too: nothing deletes the actor while it is the site's.
    await expect(writer().delete(actors).where(eq(actors.id, id))).rejects.toThrow();
  });

  test('it follows and ends a follow, and any other act in its name is refused', async () => {
    const w = await world();
    const { id } = await seedSiteAccount(w.avery.id);
    const site = localUser(id);
    expect(await followAs(site, w.tides.id)).toEqual({ ok: true, state: 'pending', created: true });
    expect(await unfollowAs(site, w.tides.id)).toEqual({ ok: true, removed: true });
    expect(await db().select().from(follows)).toEqual([]);
    const post = await seedPost(w.local, w.town, w.member);
    // Every write reads its principal again inside its transaction, and refuses there.
    await writer().transaction(async (q) => {
      const inside = { db: q, lock: true };
      const no = { ok: false, reason: 'account.site' };
      expect(await authorize('post.create', site, { communityId: w.town.id }, inside)).toEqual(no);
      expect(await authorize('vote.cast', site, { target: { kind: 'post', id: post.id } }, inside)).toEqual(no);
      expect(await authorize('profile.update', site, { actorId: id }, inside)).toEqual(no);
    });
  });

  test('a person cannot be followed, so nobody follows it', async () => {
    const w = await world();
    const { id } = await seedSiteAccount(w.avery.id);
    const reader = await seedActor(w.lemmy, 'Person', 'reader');
    const remote = { kind: 'remote', actorId: reader.id, announcedBy: null } as const;
    expect(await authorize('follow.receive', remote, { communityId: id, followApId: 'https://lemmy.test/f/1' })).toEqual({
      ok: false,
      reason: 'target.not_found',
    });
  });
});

test('its profile says what it is', async () => {
  const w = await world();
  await seedSiteAccount(w.avery.id, 'site');
  const profile = await readProfile('site', null);
  expect(profile).toMatchObject({ actor: { name: 'site' }, state: 'live', indexable: false });
  expect(profile!.bio).toMatchObject({ kind: 'markdown', source: expect.stringContaining('follows communities for this site') });
});
