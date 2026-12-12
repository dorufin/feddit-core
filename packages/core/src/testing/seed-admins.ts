import { and, eq, inArray, notInArray } from 'drizzle-orm';
import { closePools } from '../db/pools.ts';
import { authUser } from '../db/tables/auth.ts';
import { writer } from '../db/write.ts';

// The Admins tab's seeds (e2e/admin/admins*.spec.ts). Test code only.

/**
 * An admin with two-factor (its own, so specs running at once never share a sign-in: a code
 * counts once), a second admin to remove, a member with two-factor on to make an admin, and one
 * with it off. Fresh names on every run, so the lane database can keep earlier ones.
 */
async function e2e() {
  const { seedAccount, seedTwoFactor, PASSWORD } = await import('./seed-a.ts');
  const suffix = Math.random().toString(36).slice(2, 8);
  const [admin, other, maple, marten] = await Promise.all([
    seedAccount(`rosa_${suffix}`, { role: 'admin' }),
    seedAccount(`juniper_${suffix}`, { role: 'admin' }),
    seedAccount(`maple_${suffix}`),
    seedAccount(`marten_${suffix}`),
  ]);
  if (!admin || !other || !maple || !marten) throw new Error('accounts');
  const secrets = {
    admin: 'feddit-core-e2e-admins-totp-secret-01',
    other: 'feddit-core-e2e-admins-totp-secret-02',
    maple: 'feddit-core-e2e-admins-totp-secret-03',
  };
  await seedTwoFactor(admin.userId, secrets.admin);
  await seedTwoFactor(other.userId, secrets.other);
  await seedTwoFactor(maple.userId, secrets.maple);
  const person = (account: { name: string; actorId: string }, totpSecret?: string) => ({
    name: account.name,
    actorId: account.actorId,
    ...(totpSecret && { totpSecret }),
  });
  return {
    password: PASSWORD,
    admin: person(admin, secrets.admin),
    other: person(other, secrets.other),
    maple: person(maple, secrets.maple),
    marten: person(marten),
  };
}

/**
 * Makes every admin but `name` and `idle` a member, for a spec that needs the last usable admin, and turns
 * `idle`'s two-factor off, so it stays an admin who cannot use the admin pages. Prints the demoted account
 * ids for `restore`.
 */
async function solo(name: string, idle?: string) {
  const { db } = await import('../db/read.ts');
  const { actors } = await import('../db/tables/actors.ts');
  const userOf = async (who: string) => {
    const [row] = await db().select({ userId: actors.userId }).from(actors).where(eq(actors.name, who));
    if (!row?.userId) throw new Error(`no account ${who}`);
    return row.userId;
  };
  const keep = [await userOf(name), ...(idle ? [await userOf(idle)] : [])];
  const demoted = await writer()
    .update(authUser)
    .set({ role: 'user' })
    .where(and(eq(authUser.role, 'admin'), notInArray(authUser.id, keep)))
    .returning({ id: authUser.id });
  if (idle) await writer().update(authUser).set({ twoFactorEnabled: false }).where(eq(authUser.id, keep[1]!));
  return demoted.map((row) => row.id);
}

/** Makes the accounts `solo` demoted admins again. */
async function restore(ids: string[]) {
  if (ids.length > 0) await writer().update(authUser).set({ role: 'admin' }).where(inArray(authUser.id, ids));
  return ids.length;
}

if (import.meta.main) {
  try {
    const [command, arg, extra] = process.argv.slice(2);
    if (command === 'e2e') console.log(JSON.stringify(await e2e()));
    else if (command === 'solo' && arg) console.log(JSON.stringify(await solo(arg, extra)));
    else if (command === 'drain') {
      // The e2e server runs no outbox worker: write the notices the changes so far call for.
      const { drainNotices } = await import('./seed-e2.ts');
      await drainNotices();
      console.log('true');
    } else if (command === 'restore' && arg) console.log(JSON.stringify(await restore(JSON.parse(arg) as string[])));
    else
      throw new Error('usage: node packages/core/src/testing/seed-admins.ts e2e | solo <name> [idle admin] | restore <ids json> | drain');
  } finally {
    await closePools();
  }
}
