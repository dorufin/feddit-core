import type { Uuid } from '@feddit-core/schema/ids';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { otherUsableAdmins } from '../authz/actions/admins.ts';
import { siteBanned } from '../authz/roles.ts';
import { db, type Queryable } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { authUser } from '../db/tables/auth.ts';
import { writer } from '../db/write.ts';

// The site keeps at least one usable admin: role admin, two-factor on, a live actor and no site
// ban in force (authz/actions/admins.ts). Every change that can take the last one away holds the
// admins advisory lock while it decides and writes: a role change (admins/mutations.ts), turning
// two-factor off (two-factor.ts) and deleting your own account (delete.ts). Under it, a second
// change waits for the first to commit and then counts what the first left.

export const adminsLock = sql`select pg_advisory_xact_lock(hashtext('feddit-core.admins'))`;

/** Whether the account is a usable admin and no other usable admin remains. */
export async function isLastUsableAdmin(q: Queryable, userId: Uuid): Promise<boolean> {
  const [row] = await q
    .select({ id: authUser.id })
    .from(authUser)
    .innerJoin(actors, and(eq(actors.userId, authUser.id), eq(actors.local, true), eq(actors.kind, 'Person')))
    .where(
      and(
        eq(authUser.id, userId),
        eq(authUser.role, 'admin'),
        eq(authUser.twoFactorEnabled, true),
        isNull(actors.deletedAt),
        sql`not ${siteBanned(actors.id)}`,
      ),
    );
  return row !== undefined && (await otherUsableAdmins(q, userId)) === 0;
}

/** isLastUsableAdmin, read plain: for a form to refuse before it spends a password or code. Core decides again under the lock. */
export const lastUsableAdmin = (userId: Uuid) => isLastUsableAdmin(db(), userId);

/**
 * Runs `change` holding the admins lock, unless the account is the last usable admin: then it returns
 * 'last' and runs nothing. For a change written outside this transaction (better-auth's own writes),
 * which commits before the lock is let go, so a role change waiting on it counts the result.
 */
export async function unlessLastAdmin<T>(userId: Uuid, change: () => Promise<T>): Promise<{ last: true } | { last: false; value: T }> {
  return writer().transaction(async (t) => {
    await t.execute(adminsLock);
    if (await isLastUsableAdmin(t, userId)) return { last: true };
    return { last: false, value: await change() };
  });
}
