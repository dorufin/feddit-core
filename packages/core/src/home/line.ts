import type { Uuid } from '@feddit-core/schema/ids';
import { and, eq, sql } from 'drizzle-orm';
import type { OpenTx } from '../tx/tx.ts';
import { homeAddLines, homeAdds, type AddOutcome } from './tables.ts';

/** Which claim of a list's line a worker holds. One whose lease ran out and whose line another worker took no longer matches. */
export type LineClaim = { addId: Uuid; position: number; attempts: number };

export const heldBy = ({ addId, position, attempts }: LineClaim) =>
  and(
    eq(homeAddLines.addId, addId),
    eq(homeAddLines.position, position),
    eq(homeAddLines.attempts, attempts),
    eq(homeAddLines.state, 'running'),
  );

/**
 * Ends a claimed line in the caller's transaction, and its list when it was the last (the caller's mutation
 * emits `home.add_finished`). False when the claim is no longer the line's, and nothing is written.
 */
export async function endLine(
  t: OpenTx,
  claim: LineClaim,
  end: { outcome: AddOutcome; reason?: string; communityId?: Uuid },
): Promise<boolean> {
  // The list's row first: two last lines ending at once take turns, so the second sees the first's end.
  await t.db.select({ id: homeAdds.id }).from(homeAdds).where(eq(homeAdds.id, claim.addId)).for('update');
  const [ended] = await t.db
    .update(homeAddLines)
    .set({ state: 'done', leaseUntil: null, outcome: end.outcome, reason: end.reason ?? null, communityId: end.communityId ?? null })
    .where(heldBy(claim))
    .returning({ position: homeAddLines.position });
  if (!ended) return false;
  const [finished] = await t.db
    .update(homeAdds)
    .set({ finishedAt: sql`now()` })
    .where(
      and(
        eq(homeAdds.id, claim.addId),
        sql`not exists (select 1 from ${homeAddLines} where ${homeAddLines.addId} = ${claim.addId} and ${homeAddLines.state} <> 'done')`,
      ),
    )
    .returning({ id: homeAdds.id });
  if (finished) await t.emit({ type: 'home.add_finished', v: 1, addId: claim.addId });
  return true;
}
