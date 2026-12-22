import type { Uuid } from '@feddit-core/schema/ids';
import type { Queryable } from '../db/read.ts';
import { siteAccount } from './tables.ts';

// Which local Person is the account this site follows communities with (account.ts makes it). Always
// told by this row, never by the missing login: a deleted or imported person has none either.

/** The site account's actor id, or null while an admin has not made one. */
export async function siteAccountId(q: Queryable): Promise<Uuid | null> {
  const [row] = await q.select({ actorId: siteAccount.actorId }).from(siteAccount);
  return row?.actorId ?? null;
}

export const isSiteAccount = async (q: Queryable, actorId: Uuid): Promise<boolean> => (await siteAccountId(q)) === actorId;
