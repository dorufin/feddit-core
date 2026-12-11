import type { Uuid } from '@feddit-core/schema/ids';
import { symmetricDecrypt } from 'better-auth/crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { Queryable } from '../db/read.ts';
import { authTwoFactor } from '../db/tables/auth.ts';
import { auth } from './auth.ts';
import { claimTotpStep, totpStepOf } from './totp-replay.ts';

// A code from the authenticator app, asked for at the moment of an action (an admin-capable API token,
// api-tokens.ts) rather than taken from the session's sign-in. It is held to the sign-in challenge's rules:
// - one code is good once: the step is claimed in totp_steps, which the sign-in replay guard shares
//   (totp-replay.ts), so a code used to sign in is not good here, nor the other way round;
// - wrong codes count towards better-auth's lockout of the account's second factor (auth_two_factor's
//   failed_verification_count and locked_until, which the sign-in challenge counts too), at its defaults:
//   auth.ts sets no accountLockout. A missing or reused code counts nothing, as at sign-in;
// - an authenticator code only: recovery codes are not taken.

const lockout = { maxFailedAttempts: 10, durationMs: 15 * 60_000 };

export type CodeCheck = 'ok' | 'invalid' | 'locked';

/**
 * Checks `code` against the account's confirmed two-factor and claims its step. Through `q`, the caller's
 * transaction when it holds the user's row locked; a refusal's count is written there, so the caller must
 * return it, not throw.
 */
export async function checkCurrentCode(q: Queryable, userId: Uuid, code: string | undefined, now = new Date()): Promise<CodeCheck> {
  const given = (code ?? '').replace(/\s/g, '');
  const [row] = await q
    .select({ id: authTwoFactor.id, secret: authTwoFactor.secret, lockedUntil: authTwoFactor.lockedUntil })
    .from(authTwoFactor)
    .where(and(eq(authTwoFactor.userId, userId), sql`${authTwoFactor.verified} is not false`))
    .orderBy(sql`${authTwoFactor.id} desc`)
    .limit(1);
  if (!row) return 'invalid';
  if (row.lockedUntil) {
    if (row.lockedUntil.getTime() > now.getTime()) return 'locked';
    // A lock that has run out starts the count afresh, as better-auth's own check does.
    await q.update(authTwoFactor).set({ failedVerificationCount: 0, lockedUntil: null }).where(eq(authTwoFactor.id, row.id));
  }
  if (given === '') return 'invalid';
  const { secretConfig } = await (await auth()).$context;
  const step = await totpStepOf(await symmetricDecrypt({ key: secretConfig, data: row.secret }), given, now.getTime());
  if (step === null) {
    const [counted] = await q
      .update(authTwoFactor)
      .set({ failedVerificationCount: sql`coalesce(${authTwoFactor.failedVerificationCount}, 0) + 1` })
      .where(eq(authTwoFactor.id, row.id))
      .returning({ failed: authTwoFactor.failedVerificationCount });
    if ((counted?.failed ?? 0) >= lockout.maxFailedAttempts)
      await q
        .update(authTwoFactor)
        .set({ lockedUntil: new Date(now.getTime() + lockout.durationMs) })
        .where(eq(authTwoFactor.id, row.id));
    return 'invalid';
  }
  if (!(await claimTotpStep(userId, step, q))) return 'invalid';
  await q.update(authTwoFactor).set({ failedVerificationCount: 0, lockedUntil: null }).where(eq(authTwoFactor.id, row.id));
  return 'ok';
}
