import type { ActingPrincipal } from '@feddit-core/schema/authz';
import type { Uuid } from '@feddit-core/schema/ids';
import { newRsaKeyPair } from '../actor-keys.ts';
import { authorize } from '../authz/authorize.ts';
import { defineMutation } from '../tx/mutation.ts';
import { insertAccount } from './accounts.ts';
import { refusedAsResult, type Result } from './result.ts';

/**
 * An ordinary account a site admin makes for someone, sign-up open or not. It has no way in of its
 * own: its owner signs in with a code or link emailed to the address (or Google), and that proof
 * verifies the address (pre-claim.ts).
 */
export const createAccount = defineMutation({
  action: 'account.create',
  emits: ['actor.created', 'account.registered'],
  // A demotion, or someone else taking the name or address, can land after authorize().
  recheck: true,
  async run(t, grant, input: { keys: { publicKeyPem: string; privateKeyPem: string } }) {
    const account = await insertAccount(t.db, 'account.create', {
      name: grant.subject.name,
      email: grant.subject.email,
      passwordHash: null,
      keys: input.keys,
      role: 'user',
      emailVerified: false,
    });
    await t.emit({ type: 'actor.created', v: 1, actorId: account.actorId, kind: 'Person', local: true });
    await t.emit({
      type: 'account.registered',
      v: 1,
      actorId: account.actorId,
      userId: account.userId,
      inviteId: null,
      adminId: grant.actorId,
    });
    return account;
  },
});

/** account.create for web: authorize as `principal`, then create. */
export async function createAccountAs(
  principal: ActingPrincipal,
  input: { name: string; email: string; ageConfirmed: boolean },
): Promise<Result<{ actorId: Uuid }>> {
  const decision = await authorize('account.create', principal, { ...input, email: input.email.trim().toLowerCase() });
  if (!decision.ok) return decision;
  const keys = await newRsaKeyPair();
  return refusedAsResult(async () => ({ actorId: (await createAccount(decision.grant, { keys })).actorId }));
}
