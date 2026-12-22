import { createHash } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { authorize } from '../authz/authorize.ts';
import { db } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { outbox } from '../db/tables/outbox.ts';
import { invites } from '../db/tables/site.ts';
import { writer } from '../db/write.ts';
import { truncateAll } from '../testing/db.ts';
import { seedAccount, seedLocalInstance, seedTwoFactor } from '../testing/seed-a.ts';
import { findLocalPerson, loginEmail } from '../identity/handles.ts';
import { inviteCodeHash, normalizeInviteCode } from './codes.ts';
import {
  createInvite,
  createInviteAs,
  listInvites,
  lookupInvite,
  pageInvites,
  readInvite,
  revokeInvite,
  type InvitePosition,
} from './invites.ts';
import { register } from './register.ts';

beforeEach(async () => {
  await truncateAll();
  await seedLocalInstance();
});

const admin = (actorId: string) => ({ kind: 'local', actorId, siteRole: 'admin' }) as const;

test('an admin with two-factor creates an invite for a referrer; only its hash is stored', async () => {
  const avery = await seedAccount('avery', { role: 'admin' });
  await seedTwoFactor(avery.userId);
  const mira = await seedAccount('mira');
  const decision = await authorize('invite.create', admin(avery.actorId), { referrerId: mira.actorId });
  if (!decision.ok) throw new Error(decision.reason);
  const { id, code } = await createInvite(decision.grant, { label: 'Mira, her friends', maxUses: 3, expiresAt: null });
  expect(code).toMatch(/^PB-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
  const [row] = await db().select().from(invites).where(eq(invites.id, id));
  expect(row).toMatchObject({ createdBy: mira.actorId, maxUses: 3, note: 'Mira, her friends' });
  expect(JSON.stringify(row)).not.toContain(code.replaceAll('-', ''));
  // Keyed: the stored value is not a plain hash anyone could recompute from a guessed code.
  expect(row?.codeHash).not.toBe(createHash('sha256').update(normalizeInviteCode(code)).digest('hex'));
  expect(await lookupInvite(code)).toEqual({
    status: 'valid',
    inviter: { name: 'mira', handle: 'mira@a.feddit-core.test' },
    usesLeft: 3,
    maxUses: 3,
    expiresAt: null,
  });
  const [event] = await db().select({ payload: outbox.payload }).from(outbox);
  expect(event?.payload).toMatchObject({ type: 'invite.created', inviteId: id, referrerId: mira.actorId, adminId: avery.actorId });
});

test('invite administration needs a site admin with two-factor on', async () => {
  const avery = await seedAccount('avery', { role: 'admin' });
  const mira = await seedAccount('mira');
  expect(await authorize('invite.create', admin(avery.actorId), { referrerId: mira.actorId })).toEqual({
    ok: false,
    reason: 'admin.two_factor_required',
  });
  expect(
    await authorize('invite.create', { kind: 'local', actorId: mira.actorId, siteRole: 'user' }, { referrerId: mira.actorId }),
  ).toEqual({
    ok: false,
    reason: 'auth.admin_required',
  });
  // A session that still says admin after a demotion does not help.
  expect(await authorize('invite.create', admin(mira.actorId), { referrerId: mira.actorId })).toEqual({
    ok: false,
    reason: 'auth.admin_required',
  });
});

test('a revoked invite stops working, and the table shows who used each invite', async () => {
  const avery = await seedAccount('avery', { role: 'admin' });
  await seedTwoFactor(avery.userId);
  const created = await authorize('invite.create', admin(avery.actorId), { referrerId: avery.actorId });
  if (!created.ok) throw new Error(created.reason);
  const { id, code } = await createInvite(created.grant, {
    label: 'Founding group',
    maxUses: 5,
    reservedName: 'support',
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  const lena = await register({ inviteCode: code, name: 'lena', email: 'lena@example.test', password: 'twelve chars ok', age: 20 });
  expect(lena.ok).toBe(true);

  const revoked = await authorize('invite.revoke', admin(avery.actorId), { inviteId: id });
  if (!revoked.ok) throw new Error(revoked.reason);
  await revokeInvite(revoked.grant, undefined);
  expect((await lookupInvite(code)).status).toBe('revoked');
  expect(await register({ inviteCode: code, name: 'omar', email: 'omar@example.test', password: 'twelve chars ok', age: 20 })).toEqual({
    ok: false,
    reason: 'invite.revoked',
  });
  expect(await authorize('invite.revoke', admin(avery.actorId), { inviteId: id })).toEqual({ ok: false, reason: 'invite.revoked' });

  const listed = await listInvites(admin(avery.actorId));
  if (!listed.ok) throw new Error(`refused: ${listed.reason}`);
  const [row] = listed.invites;
  expect(row).toMatchObject({
    label: 'Founding group',
    reservedName: 'support',
    referrer: { name: 'avery', handle: 'avery@a.feddit-core.test' },
    uses: 1,
    maxUses: 5,
    status: 'revoked',
    usedBy: [{ name: 'lena', handle: 'lena@a.feddit-core.test', emailVerified: false, deleted: false }],
  });
});

test('a local handle in any of its spellings names a person and their login', async () => {
  const avery = await seedAccount('Avery');
  for (const input of ['avery', '@Avery', '@avery@a.feddit-core.test'])
    expect(await findLocalPerson(input)).toEqual({ id: avery.actorId, name: 'Avery' });
  expect(await findLocalPerson('@avery@lemmy.world')).toBeNull();
  expect(await loginEmail('@avery')).toBe('avery@example.test');
  expect(await loginEmail('Someone@Example.test')).toBe('someone@example.test');
});

/** Backends in this database waiting on a lock. */
const waitingOnLocks = async () => {
  const [row] = await db().execute<{ waiting: number }>(
    sql`select count(*)::int as waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
  );
  return row?.waiting ?? 0;
};

test('two invites at once by one admin who refers themselves: both made, no deadlock', async () => {
  const avery = await seedAccount('avery', { role: 'admin' });
  await seedTwoFactor(avery.userId);
  // A third transaction holds the admin's row FOR SHARE, as each create's principal refresh
  // does. Had the referrer read asked for more, both creates would queue behind it holding
  // their own FOR SHARE, and its commit would leave each waiting for the other (40P01).
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  const holder = writer().transaction(async (t) => {
    await t.select({ id: actors.id }).from(actors).where(eq(actors.id, avery.actorId)).for('share');
    await released;
  });
  const input = { referrerId: avery.actorId, label: null, maxUses: 1, expiresAt: null };
  let settled = false;
  const both = Promise.all([createInviteAs(admin(avery.actorId), input), createInviteAs(admin(avery.actorId), input)]).finally(
    () => (settled = true),
  );
  await expect.poll(async () => settled || (await waitingOnLocks()) >= 2).toBe(true);
  release();
  await holder;
  expect((await both).map((result) => result.ok)).toEqual([true, true]);
  expect(await db().select().from(invites)).toHaveLength(2);
});

test('the code hash ignores case and separators, and depends on the key', () => {
  const [one, two] = [Buffer.alloc(32, 1), Buffer.alloc(32, 2)];
  expect(inviteCodeHash('pb 7k2q xm4d', one)).toBe(inviteCodeHash('PB-7K2Q-XM4D', one));
  expect(inviteCodeHash('PB-7K2Q-XM4D', one)).not.toBe(inviteCodeHash('PB-7K2Q-XM4D', two));
});

test('the invites page newest first without skipping one that shares its time, and one invite reads by its id', async () => {
  const avery = await seedAccount('avery', { role: 'admin' });
  await seedTwoFactor(avery.userId);
  const ids: string[] = [];
  for (const label of ['a', 'b', 'c']) {
    const made = await createInviteAs(admin(avery.actorId), { referrerId: avery.actorId, label, maxUses: 1, expiresAt: null });
    if (!made.ok) throw new Error(made.reason);
    ids.push(made.id);
  }
  await writer().execute(sql`update invites set created_at = '2026-12-01 10:00:00.123456+00' where id in (${ids[0]}, ${ids[1]})`);
  const labels: (string | null)[] = [];
  let after: InvitePosition | null = null;
  do {
    const page = await pageInvites(admin(avery.actorId), { after, limit: 1 });
    if (!page.ok) throw new Error(page.reason);
    labels.push(...page.invites.slice(0, 1).map((row) => row.label));
    after = page.invites.length > 1 ? page.invites[0]!.position : null;
  } while (after);
  expect(labels[0]).toBe('c');
  expect(labels.toSorted()).toEqual(['a', 'b', 'c']);
  expect(await readInvite(admin(avery.actorId), ids[1]!)).toMatchObject({ ok: true, invite: { id: ids[1], label: 'b', status: 'valid' } });
  expect(await readInvite({ kind: 'local', actorId: avery.actorId, siteRole: 'user' }, ids[1]!)).toEqual({
    ok: false,
    reason: 'auth.admin_required',
  });
});
