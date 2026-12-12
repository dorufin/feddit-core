import type { Uuid } from '@feddit-core/schema/ids';
import { eq } from 'drizzle-orm';
import type { Authorized } from '../authz/brand.ts';
import { actors } from '../db/tables/actors.ts';
import { authUser } from '../db/tables/auth.ts';
import { revokeAdminTokens } from '../identity/api-tokens.ts';
import { checkCurrentCode } from '../identity/current-code.ts';
import { adminsLock } from '../identity/last-admin.ts';
import { writeModlog } from '../modlog/write.ts';
import { vanished } from '../moderation/shared.ts';
import { defineMutation, type MutationTx } from '../tx/mutation.ts';

// Making a site admin (admin.grant) and removing one or stepping down (admin.revoke). Each takes a
// fresh code from the acting admin's authenticator app (identity/current-code.ts, as an admin API
// token does), checked last before the write so a good code is spent only on a change that is made.
//
// The outer mutation takes the admins advisory lock before the recheck (recheck: 'inner'): a
// step-down updates the acting admin's own auth_user row, which the recheck's principal refresh
// holds FOR SHARE, and two admins removing each other would each hold their own row and wait for
// the other's (40P01). Under the lock, the second waits whole, then its recheck sees the first.
// Turning two-factor off and deleting your own account take the same lock (identity/last-admin.ts).
//
// Taking the role away also revokes the account's tokens with an admin:* scope, in this transaction;
// a later grant does not bring them back.

export type AdminChange = {
  /** The acting admin's current authenticator code. */
  code: string | undefined;
  /** Shown with the public modlog row; null for none. */
  reason: string | null;
};

export type AdminChanged = { ok: true; modlogId: Uuid } | { ok: false; reason: 'admin.code_invalid' | 'admin.code_locked' };

async function apply(
  t: MutationTx<'admin.changed'>,
  grant: Authorized<'admin.grant'> | Authorized<'admin.revoke'>,
  input: AdminChange,
  admin: boolean,
): Promise<AdminChanged> {
  const { targetActorId } = grant.subject;
  const [me] = await t.db.select({ userId: actors.userId }).from(actors).where(eq(actors.id, grant.actorId));
  if (!me?.userId) throw vanished(`admin change by ${grant.actorId}`);
  const checked = await checkCurrentCode(t.db, me.userId, input.code);
  if (checked !== 'ok') return { ok: false, reason: checked === 'locked' ? 'admin.code_locked' : 'admin.code_invalid' };
  const [target] = await t.db.select({ apId: actors.apId, userId: actors.userId }).from(actors).where(eq(actors.id, targetActorId));
  if (!target?.userId) throw vanished(`admin change of ${targetActorId}`);
  await t.db
    .update(authUser)
    .set({ role: admin ? 'admin' : 'user', updatedAt: new Date() })
    .where(eq(authUser.id, target.userId));
  if (!admin) await revokeAdminTokens(t.db, target.userId);
  const modlogId = await writeModlog(t.db, grant, {
    community: null,
    target: { actorId: targetActorId, apId: target.apId },
    reason: input.reason,
  });
  await t.emit({ type: 'admin.changed', v: 1, actorId: grant.actorId, targetActorId, admin, modlogId });
  return { ok: true, modlogId };
}

const grantRole = defineMutation({
  action: 'admin.grant',
  emits: ['admin.changed'],
  recheck: true,
  run: (t, grant, input: AdminChange) => apply(t, grant, input, true),
});

const revokeRole = defineMutation({
  action: 'admin.revoke',
  emits: ['admin.changed'],
  recheck: true,
  run: (t, grant, input: AdminChange) => apply(t, grant, input, false),
});

/** Makes grant.subject's person an admin. */
export const grantAdmin = defineMutation({
  action: 'admin.grant',
  emits: ['admin.changed'],
  recheck: 'inner',
  async run(t, grant, input: AdminChange) {
    await t.db.execute(adminsLock);
    return grantRole.within(t, grant, input);
  },
});

/** Removes grant.subject's person as an admin; the acting admin steps down when it is themselves. */
export const revokeAdmin = defineMutation({
  action: 'admin.revoke',
  emits: ['admin.changed'],
  recheck: 'inner',
  async run(t, grant, input: AdminChange) {
    await t.db.execute(adminsLock);
    return revokeRole.within(t, grant, input);
  },
});
