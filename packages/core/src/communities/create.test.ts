import { createSign, createVerify } from 'node:crypto';
import type { Principal } from '@feddit-core/schema/authz';
import { and, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { newRsaKeyPair } from '../actor-keys.ts';
import { authorize } from '../authz/authorize.ts';
import { db } from '../db/read.ts';
import { actorKeys, actors, communityLanguages } from '../db/tables/actors.ts';
import { authUser } from '../db/tables/auth.ts';
import { siteBans } from '../bans/tables.ts';
import { communityModerators, modlog } from '../db/tables/moderation.ts';
import { writer } from '../db/write.ts';
import { readModlog } from '../modlog/read.ts';
import { truncateAll } from '../testing/db.ts';
import { seedSetting } from '../testing/seed-a.ts';
import { grantFor, outboxEvents, seedCommunityRemoval, seedModerator } from '../testing/seed-az.ts';
import { person, remote, sampleCommunity, seedCommunityWorld, seedPerson } from '../testing/seed-f.ts';
import { seedActor } from '../testing/seed.ts';
import { Refused } from '../tx/refused.ts';
import { communityCreateAccess, createCommunity, createCommunityAs } from './create.ts';
import { MEMBER_COMMUNITY_CAP, MEMBER_CREATE_RATE, membersCanCreateCommunities } from './member-create.ts';
import { communityRules } from './tables.ts';

beforeEach(truncateAll);

const world = async () => {
  const w = await seedCommunityWorld();
  return { ...w, admin: person(w.people.admin.id, 'admin') };
};

/** Creates a community as the admin, or fails the test with the refusal. */
async function created(principal: Principal, input: Parameters<typeof createCommunityAs>[1]) {
  const result = await createCommunityAs(principal, input);
  if (!result.ok) throw new Error(`community.create refused: ${result.reason}`);
  return result;
}

describe('community.create policy', () => {
  test('only a site admin with two-factor is allowed, and each other principal gets its exact reason', async () => {
    const { instances, people, admin } = await world();
    const elsewhere = await seedActor(instances.local, 'Group', 'elsewhere');
    await seedModerator(elsewhere, people.moderator, { role: 'owner' });
    const table: [string, Principal, string][] = [
      ['anonymous', { kind: 'anonymous' }, 'auth.required'],
      ['a local user', person(people.user.id), 'auth.admin_required'],
      ['the owner of another community', person(people.moderator.id), 'auth.admin_required'],
      ['an admin the database has without two-factor', person(people.adminWithoutTwoFactor.id, 'admin'), 'admin.two_factor_required'],
      ['a remote actor', remote(people.remoteUser.id), 'auth.admin_required'],
    ];
    for (const [who, principal, reason] of table) {
      expect(await authorize('community.create', principal, { name: 'news' }), who).toEqual({ ok: false, reason });
    }
    const allowed = await authorize('community.create', admin, { name: 'news' });
    expect(allowed).toMatchObject({ ok: true, grant: { authority: { kind: 'site-admin', actorId: people.admin.id } } });
  });

  test('names follow the other new local actors: valid, not reserved, free in any case among Groups and Persons', async () => {
    const { people, admin } = await world();
    await created(admin, { name: 'news' });
    const table: [string, string][] = [
      ['', 'name.invalid'],
      ['two words', 'name.invalid'],
      ['x'.repeat(51), 'name.invalid'],
      ['naïve', 'name.invalid'],
      ['Admin', 'name.reserved'],
      ['NEWS', 'name.taken'],
      [people.user.name.toUpperCase(), 'name.taken'],
    ];
    for (const [name, reason] of table) {
      expect(await authorize('community.create', admin, { name }), name).toEqual({ ok: false, reason });
    }
    expect(await createCommunityAs(admin, { name: 'News' })).toEqual({ ok: false, reason: 'name.taken' });
  });

  test('two creates of one name at once: one succeeds, the other is refused with name.taken', async () => {
    const { admin } = await world();
    const results = await Promise.all([createCommunityAs(admin, { name: 'race' }), createCommunityAs(admin, { name: 'RACE' })]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([{ ok: false, reason: 'name.taken' }]);
    expect(
      await db()
        .select({ id: actors.id })
        .from(actors)
        .where(sql`lower(${actors.name}) = 'race'`),
    ).toHaveLength(1);
  });
});

describe('community.create', () => {
  test('writes the Group with its endpoints, sidebar, languages, rules in order and the admin as owner, and emits actor.created in the same transaction', async () => {
    const { people, admin } = await world();
    const community = await created(admin, { name: 'news', ...sampleCommunity, sensitive: true });
    expect(community).toMatchObject({ name: 'news', apId: 'https://feddit.test/ap/c.news' });

    const [row] = await db().select().from(actors).where(eq(actors.id, community.id));
    expect(row).toMatchObject({
      kind: 'Group',
      local: true,
      raw: null,
      userId: null,
      name: 'news',
      displayName: 'Local news',
      apId: 'https://feddit.test/ap/c.news',
      inboxUrl: 'https://feddit.test/ap/c.news/inbox',
      outboxUrl: 'https://feddit.test/ap/c.news/outbox',
      followersUrl: 'https://feddit.test/ap/c.news/followers',
      sharedInboxUrl: 'https://feddit.test/inbox',
      featuredUrl: 'https://feddit.test/ap/c.news/featured',
      moderatorsUrl: 'https://feddit.test/ap/c.news/moderators',
      summaryMd: sampleCommunity.description,
      sensitive: true,
      nsfl: false,
      postingRestrictedToMods: false,
      postingWarning: 'Read the rules before you post.',
    });
    expect(row?.summaryHtml).toContain('<strong>matters</strong>');
    expect(row?.publishedAt).toBeInstanceOf(Date);

    const languages = await db().select({ language: communityLanguages.language }).from(communityLanguages);
    expect(languages.map((entry) => entry.language).sort()).toEqual(['de', 'en']);

    const rules = await db()
      .select()
      .from(communityRules)
      .where(eq(communityRules.communityId, community.id))
      .orderBy(communityRules.position);
    expect(rules.map(({ position, title, bodyMd }) => ({ position, title, bodyMd }))).toEqual([
      { position: 1, title: 'Be civil', bodyMd: 'No harassment, slurs or *dogpiling*.' },
      { position: 2, title: 'Stay on topic', bodyMd: null },
      { position: 3, title: 'No spam', bodyMd: null },
    ]);
    expect(rules[0]?.bodyHtml).toContain('<em>dogpiling</em>');
    expect(rules[1]?.bodyHtml).toBeNull();

    const moderators = await db().select().from(communityModerators).where(eq(communityModerators.communityId, community.id));
    expect(moderators).toMatchObject([{ moderatorId: people.admin.id, role: 'owner', source: 'local', expiresAt: null }]);
    expect(moderators[0]?.verifiedAt).toBeInstanceOf(Date);

    expect(await outboxEvents()).toEqual([{ type: 'actor.created', v: 1, actorId: community.id, kind: 'Group', local: true }]);
    const [same] = await db().execute<{ same: boolean }>(
      sql`select (select (tx_id::text::numeric % 4294967296)::text from outbox) = (select xmin::text from actors where id = ${community.id}) as same`,
    );
    expect(same?.same).toBe(true);
  });

  test('logs the creation by the admin in the modlog, in the create transaction', async () => {
    const { people, admin } = await world();
    const community = await created(admin, { name: 'news' });
    const log = await readModlog({ communityId: community.id }, { audience: 'public' });
    expect(log).toMatchObject([
      {
        action: 'community.create',
        actorId: people.admin.id,
        actorApId: people.admin.apId,
        communityId: community.id,
        communityApId: community.apId,
        targetActorId: null,
        reason: null,
        public: true,
        authority: { kind: 'site-admin', actorId: people.admin.id },
      },
    ]);
    const [same] = await db().execute<{ same: boolean }>(
      sql`select (select xmin::text from modlog where community_id = ${community.id}) = (select xmin::text from actors where id = ${community.id}) as same`,
    );
    expect(same?.same).toBe(true);
  });

  test('stores an RSA signing key under <ap_id>#main-key that signs and verifies', async () => {
    const { admin } = await world();
    const community = await created(admin, { name: 'news' });
    const [key] = await db().select().from(actorKeys).where(eq(actorKeys.actorId, community.id));
    expect(key).toMatchObject({ keyId: 'https://feddit.test/ap/c.news#main-key', algorithm: 'rsa' });
    const signature = createSign('sha256').update('(request-target): post /inbox').sign(key!.privateKeyPem!);
    expect(createVerify('sha256').update('(request-target): post /inbox').verify(key!.publicKeyPem, signature)).toBe(true);
  });

  test('a defaults-only create is open to everyone and carries no age gate', async () => {
    const { admin } = await world();
    const community = await created(admin, { name: 'plain' });
    const [row] = await db().select().from(actors).where(eq(actors.id, community.id));
    expect(row).toMatchObject({
      displayName: null,
      summaryMd: null,
      summaryHtml: null,
      sensitive: false,
      nsfl: false,
      postingRestrictedToMods: false,
      postingWarning: null,
    });
  });

  test('not safe for life implies the age gate', async () => {
    const { admin } = await world();
    const community = await created(admin, { name: 'dark', nsfl: true, sensitive: false });
    const [row] = await db().select({ sensitive: actors.sensitive, nsfl: actors.nsfl }).from(actors).where(eq(actors.id, community.id));
    expect(row).toEqual({ sensitive: true, nsfl: true });
  });

  test.each([
    ['sixteen rules', { rules: Array.from({ length: 16 }, (_, index) => ({ title: `Rule ${index}` })) }],
    ['a rule without a title', { rules: [{ title: '   ' }] }],
    ['an upper-case language', { languages: ['EN'] }],
    ['a blank display name', { displayName: '  ' }],
    ['a sidebar over 10,000 characters', { description: 'x'.repeat(10_001) }],
    ['a posting warning over 500 characters', { postingWarning: 'x'.repeat(501) }],
  ])('%s is community.invalid and writes nothing', async (_, fields) => {
    const { admin } = await world();
    expect(await createCommunityAs(admin, { name: 'bad', ...fields })).toEqual({ ok: false, reason: 'community.invalid' });
    expect(await db().select({ id: actors.id }).from(actors).where(eq(actors.name, 'bad'))).toEqual([]);
    expect(await outboxEvents()).toEqual([]);
  });

  test('an admin whose two-factor went off after authorize() is refused by the recheck, with nothing written', async () => {
    const { people, admin } = await world();
    const grant = await grantFor('community.create', admin, { name: 'late' });
    await writer().update(authUser).set({ twoFactorEnabled: false }).where(eq(authUser.id, people.admin.userId!));
    const keys = await newRsaKeyPair();
    await expect(createCommunity(grant, { fields: {}, keys })).rejects.toThrowError(new Refused('community.create', 'auth.admin_required'));
    expect(await db().select({ id: actors.id }).from(actors).where(eq(actors.name, 'late'))).toEqual([]);
    expect(await db().select({ id: modlog.id }).from(modlog)).toEqual([]);
    expect(await outboxEvents()).toEqual([]);
  });
});

describe('community.create by members', () => {
  /** The community world, members allowed or not, and a member with two-factor on (Tess). */
  const members = async (allowed: boolean) => {
    const w = await world();
    if (allowed) await seedSetting('communities.member_create', true);
    const member = await seedPerson(w.instances.local, 'tess', { twoFactor: true });
    return { ...w, member, tess: person(member.id) };
  };

  type Row = Awaited<ReturnType<typeof seedActor>>;
  /** A community `actor` created `hoursAgo`, as createCommunity records it: the local Group, its owner and its modlog row. */
  const createdBefore = async (actor: Row, name: string, hoursAgo: number, extra: Partial<Row> = {}) => {
    const community = await seedActor({ id: actor.instanceId, domain: 'feddit.test', local: true }, 'Group', name, extra);
    await seedModerator(community, actor, { role: 'owner' });
    await writer()
      .insert(modlog)
      .values({
        id: crypto.randomUUID(),
        action: 'community.create',
        actorId: actor.id,
        actorApId: actor.apId,
        communityId: community.id,
        communityApId: community.apId,
        authority: { kind: 'local-role', actorId: actor.id, role: 'user', communityId: null },
        createdAt: new Date(Date.now() - hoursAgo * 3_600_000),
      });
    return community;
  };
  /** Created long enough ago that the rate window has passed. */
  const old = MEMBER_CREATE_RATE.hours + 1;

  test('the gate, by who asks and whether the setting is on', async () => {
    const off = await members(false);
    const withoutTwoFactor = await seedPerson(off.instances.local, 'uma');
    const unverified = await seedPerson(off.instances.local, 'vic', { twoFactor: true, emailVerified: false });
    const table: [string, Principal, string, string][] = [
      ['a visitor', { kind: 'anonymous' }, 'auth.required', 'auth.required'],
      ['a member without two-factor', person(withoutTwoFactor.id), 'auth.admin_required', 'auth.two_factor_required'],
      ['a member with two-factor', off.tess, 'auth.admin_required', 'ok'],
      ['a member whose email is unverified', person(unverified.id), 'auth.admin_required', 'auth.email_unverified'],
      ['a remote actor', remote(off.people.remoteUser.id), 'auth.admin_required', 'auth.admin_required'],
    ];
    const decide = async (principal: Principal) => {
      const decision = await authorize('community.create', principal, { name: 'news' });
      return decision.ok ? 'ok' : decision.reason;
    };
    for (const [who, principal, whenOff] of table) expect(await decide(principal), `${who}, setting off`).toBe(whenOff);
    await seedSetting('communities.member_create', true);
    for (const [who, principal, , whenOn] of table) {
      expect(await decide(principal), `${who}, setting on`).toBe(whenOn);
      const access = await communityCreateAccess(principal);
      expect(access.ok ? 'ok' : access.reason, `${who}, /c/new`).toBe(whenOn);
    }
    expect(await authorize('community.create', off.tess, { name: 'news' })).toMatchObject({
      ok: true,
      grant: { authority: { kind: 'local-role', actorId: off.member.id, role: 'user', communityId: null } },
    });
  });

  test('a member with two-factor creates a community they own, logged under their own authority', async () => {
    const { member, tess } = await members(true);
    const community = await created(tess, { name: 'garden', displayName: 'Garden' });
    const moderators = await db().select().from(communityModerators).where(eq(communityModerators.communityId, community.id));
    expect(moderators).toMatchObject([{ moderatorId: member.id, role: 'owner' }]);
    const log = await readModlog({ communityId: community.id }, { audience: 'public' });
    expect(log).toMatchObject([
      {
        action: 'community.create',
        actorId: member.id,
        authority: { kind: 'local-role', actorId: member.id, role: 'user', communityId: null },
      },
    ]);
  });

  test('a suspended, a banned and a deleted member are refused, before and at the write', async () => {
    const { instances } = await members(true);
    const suspended = await seedPerson(instances.local, 'sam', { twoFactor: true });
    const banned = await seedPerson(instances.local, 'bo', { twoFactor: true });
    const deleted = await seedPerson(instances.local, 'del', { twoFactor: true });
    await writer()
      .insert(siteBans)
      .values({ actorId: suspended.id, source: 'local', expiresAt: new Date(Date.now() + 86_400_000) });
    await writer().insert(siteBans).values({ actorId: banned.id, source: 'local' });
    await writer().update(actors).set({ deletedAt: new Date() }).where(eq(actors.id, deleted.id));
    const table: [string, string, string][] = [
      ['suspended', suspended.id, 'auth.site_banned'],
      ['banned', banned.id, 'auth.site_banned'],
      ['deleted', deleted.id, 'auth.actor_deleted'],
    ];
    for (const [who, id, reason] of table) {
      expect(await communityCreateAccess(person(id)), who).toEqual({ ok: false, reason });
      expect(await createCommunityAs(person(id), { name: `by_${who}` }), who).toEqual({ ok: false, reason });
    }
    // A ban that has run out no longer refuses.
    await writer()
      .update(siteBans)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(siteBans.actorId, suspended.id));
    expect(await communityCreateAccess(person(suspended.id))).toEqual({ ok: true });
    expect(
      await db()
        .select({ id: actors.id })
        .from(actors)
        .where(sql`${actors.name} like 'by_%'`),
    ).toEqual([]);
  });

  test('a member may have created up to the cap of live communities; deleted and removed ones free a place, handed-over ones do not', async () => {
    const { member, tess, people } = await members(true);
    const made = [];
    for (let index = 0; index < MEMBER_COMMUNITY_CAP - 1; index++) made.push(await createdBefore(member, `old${index}`, old));
    expect(await communityCreateAccess(tess)).toEqual({ ok: true });
    made.push(await createdBefore(member, 'third', old));
    expect(await communityCreateAccess(tess)).toEqual({ ok: false, reason: 'community.create_limit' });
    expect(await createCommunityAs(tess, { name: 'fourth' })).toEqual({ ok: false, reason: 'community.create_limit' });

    // Handing a community to another owner and leaving it keeps it counted against its creator.
    await seedModerator(made[0]!, people.other, { role: 'owner' });
    await writer()
      .delete(communityModerators)
      .where(and(eq(communityModerators.communityId, made[0]!.id), eq(communityModerators.moderatorId, member.id)));
    expect(await communityCreateAccess(tess)).toEqual({ ok: false, reason: 'community.create_limit' });

    await writer().update(actors).set({ deletedAt: new Date() }).where(eq(actors.id, made[1]!.id));
    expect(await communityCreateAccess(tess)).toEqual({ ok: true });
    await created(tess, { name: 'fourth' });
    expect(await communityCreateAccess(tess)).toEqual({ ok: false, reason: 'community.create_limit' });
    await seedCommunityRemoval(made[2]!);
    expect(await communityCreateAccess(tess)).toEqual({ ok: true });
  });

  test('two creates at once one below the cap: one succeeds, the other is refused at the cap', async () => {
    const { member, tess } = await members(true);
    for (let index = 0; index < MEMBER_COMMUNITY_CAP - 1; index++) await createdBefore(member, `old${index}`, old);
    // Both authorized and keyed first, so the two writes start together.
    const runs = await Promise.all(
      ['left', 'right'].map(async (name) => ({ grant: await grantFor('community.create', tess, { name }), keys: await newRsaKeyPair() })),
    );
    const results = await Promise.allSettled(runs.map(({ grant, keys }) => createCommunity(grant, { fields: {}, keys })));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []))).toEqual([
      new Refused('community.create', 'community.create_limit'),
    ]);
    expect(
      await db()
        .select({ id: actors.id })
        .from(actors)
        .where(sql`${actors.name} in ('left', 'right')`),
    ).toHaveLength(1);
  });

  test('a member creates at most the rate in its window, deleted creations included', async () => {
    const { tess } = await members(true);
    const first = await created(tess, { name: 'one' });
    await created(tess, { name: 'two' });
    expect(await createCommunityAs(tess, { name: 'three' })).toEqual({ ok: false, reason: 'community.rate_limited' });
    await writer().update(actors).set({ deletedAt: new Date() }).where(eq(actors.id, first.id));
    expect(await communityCreateAccess(tess)).toEqual({ ok: false, reason: 'community.rate_limited' });
  });

  test('only creations inside the rate window count towards it', async () => {
    const { member, tess } = await members(true);
    // Deleted, so it is not one of the live ones the cap counts.
    await createdBefore(member, 'longago', old, { deletedAt: new Date() });
    await createdBefore(member, 'recent', 1);
    expect(await communityCreateAccess(tess)).toEqual({ ok: true });
    await createdBefore(member, 'recent2', MEMBER_CREATE_RATE.hours - 1);
    expect(await communityCreateAccess(tess)).toEqual({ ok: false, reason: 'community.rate_limited' });
  });

  test('a site admin is neither capped nor rate limited, whatever the setting', async () => {
    const { people, admin } = await members(false);
    for (let index = 0; index < MEMBER_COMMUNITY_CAP + 2; index++) await createdBefore(people.admin, `old${index}`, 1);
    await created(admin, { name: 'more' });
    await created(admin, { name: 'evenmore' });
  });

  test('a member gets the same name rules as an admin', async () => {
    const { people, tess } = await members(true);
    await created(tess, { name: 'news' });
    const table: [string, string][] = [
      ['two words', 'name.invalid'],
      ['Admin', 'name.reserved'],
      ['NEWS', 'name.taken'],
      [people.user.name.toUpperCase(), 'name.taken'],
    ];
    for (const [name, reason] of table) expect(await authorize('community.create', tess, { name }), name).toEqual({ ok: false, reason });
  });

  test('turning the setting off stops new member creates only: their communities and ownership stay', async () => {
    const { tess } = await members(true);
    const community = await created(tess, { name: 'garden' });
    const grant = await grantFor('community.create', tess, { name: 'late' });
    await seedSetting('communities.member_create', false);
    expect(await membersCanCreateCommunities()).toBe(false);
    // A grant from before the switch is refused by the recheck.
    const keys = await newRsaKeyPair();
    await expect(createCommunity(grant, { fields: {}, keys })).rejects.toThrowError(new Refused('community.create', 'auth.admin_required'));
    expect(await communityCreateAccess(tess)).toEqual({ ok: false, reason: 'auth.admin_required' });
    const [row] = await db().select({ deletedAt: actors.deletedAt }).from(actors).where(eq(actors.id, community.id));
    expect(row).toEqual({ deletedAt: null });
    expect(await authorize('community.update', tess, { communityId: community.id })).toMatchObject({ ok: true });
    expect(await db().select({ id: actors.id }).from(actors).where(eq(actors.name, 'late'))).toEqual([]);
  });
});
