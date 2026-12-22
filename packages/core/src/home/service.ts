import type { ActingPrincipal } from '@feddit-core/schema/authz';
import type { Uuid } from '@feddit-core/schema/ids';
import { and, eq } from 'drizzle-orm';
import { authorize } from '../authz/authorize.ts';
import { actors } from '../db/tables/actors.ts';
import { follows } from '../db/tables/follows.ts';
import type { WriteTx } from '../db/write.ts';
import { requestFollow } from '../follows/follow.ts';
import { refusedAsResult, type Result } from '../identity/result.ts';
import { writeModlog } from '../modlog/write.ts';
import { defineMutation } from '../tx/mutation.ts';
import { Refused } from '../tx/refused.ts';
import type { OpenTx } from '../tx/tx.ts';
import { endLine, type LineClaim } from './line.ts';
import { siteAccountId } from './site-account.ts';
import { homeCommunities } from './tables.ts';

// Putting a remote community on Home and taking it off. Going on Home makes sure its posts arrive:
// the site account asks to join it (the usual Follow, sent again by the usual job). Coming off keeps
// the join. Each change is one modlog row for admins only, with the community as its target.

/**
 * The site account asks to join a community, in the caller's open transaction, whose mutation must
 * emit `follow.requested` and `follow.accepted`. Joining twice changes nothing.
 */
export async function joinAsSite(t: OpenTx, action: string, communityId: Uuid): Promise<void> {
  const actorId = await siteAccountId(t.db);
  if (!actorId) throw new Refused(action, 'site_account.missing');
  const decision = await authorize('follow.request', { kind: 'local', actorId, siteRole: 'user' }, { communityId }, { db: t.db });
  if (!decision.ok) throw new Refused(action, decision.reason);
  await requestFollow.within(t, decision.grant);
}

const apIdOf = async (db: WriteTx, communityId: Uuid): Promise<string> => {
  const [row] = await db.select({ apId: actors.apId }).from(actors).where(eq(actors.id, communityId));
  return row!.apId;
};

/**
 * Puts a community on Home, and has the site account join it, also when it is there already or a member has
 * joined it: its posts then do not hang on one member. `line` is a line of an add list, which ends in the same
 * transaction.
 */
export const putOnHome = defineMutation({
  action: 'home.put',
  emits: ['home.changed', 'home.add_finished', 'follow.requested', 'follow.accepted'],
  recheck: true,
  async run(t, grant, { line }: { line?: LineClaim }) {
    const { communityId } = grant.subject;
    await joinAsSite(t, 'home.put', communityId);
    const [added] = await t.db
      .insert(homeCommunities)
      .values({ communityId, addedBy: grant.actorId })
      .onConflictDoNothing()
      .returning({ id: homeCommunities.communityId });
    if (line && !(await endLine(t, line, { outcome: added ? 'added' : 'already', communityId })))
      // The lease ran out and another worker has the line: it answers for it, and this write is undone.
      throw new Error('home.put: the line is no longer this claim’s');
    if (!added) return { changed: false };
    const target = { actorId: communityId, apId: await apIdOf(t.db, communityId) };
    const modlogId = await writeModlog(t.db, grant, { community: null, target, reason: null, details: { public: false } });
    await t.emit({ type: 'home.changed', v: 1, communityId, onHome: true, actorId: grant.actorId, modlogId });
    return { changed: true };
  },
});

export const takeOffHome = defineMutation({
  action: 'home.remove',
  emits: ['home.changed'],
  recheck: true,
  async run(t, grant, _input: void) {
    const { communityId } = grant.subject;
    const [taken] = await t.db
      .delete(homeCommunities)
      .where(eq(homeCommunities.communityId, communityId))
      .returning({ id: homeCommunities.communityId });
    if (!taken) return { changed: false };
    const target = { actorId: communityId, apId: await apIdOf(t.db, communityId) };
    const modlogId = await writeModlog(t.db, grant, { community: null, target, reason: null, details: { public: false } });
    await t.emit({ type: 'home.changed', v: 1, communityId, onHome: false, actorId: grant.actorId, modlogId });
    return { changed: true };
  },
});

/**
 * The site account asks to join a community once more, whether its request was never answered, or its server
 * accepted and has since forgotten it: an old follow is never sent again. The old one ends here alone, with no Undo:
 * sent beside the new Follow it could arrive after it and end that one. A server that forgot us needs only the
 * Follow, and one that still counts us answers it with another Accept. The new follow has an id of its own, waits as
 * a first one does and is sent again as one is (follows/retry.ts); an answer to the old id matches nothing.
 */
export const joinAgain = defineMutation({
  action: 'home.join',
  emits: ['follow.requested', 'follow.accepted'],
  recheck: true,
  async run(t, grant, _input: void) {
    const { communityId } = grant.subject;
    const actorId = await siteAccountId(t.db);
    if (!actorId) throw new Refused('home.join', 'site_account.missing');
    await t.db.delete(follows).where(and(eq(follows.followerId, actorId), eq(follows.followeeId, communityId)));
    await joinAsSite(t, 'home.join', communityId);
    const target = { actorId: communityId, apId: await apIdOf(t.db, communityId) };
    await writeModlog(t.db, grant, { community: null, target, reason: null, details: { public: false } });
  },
});

/** home.join for web. */
export async function joinAgainAs(principal: ActingPrincipal, communityId: Uuid): Promise<Result<object>> {
  const decision = await authorize('home.join', principal, { communityId });
  if (!decision.ok) return decision;
  return refusedAsResult(async () => {
    await joinAgain(decision.grant);
    return {};
  });
}

/** home.put for web. One that is on Home already stays, and the site joins it if it has not. */
export async function putOnHomeAs(principal: ActingPrincipal, communityId: Uuid): Promise<Result<{ changed: boolean }>> {
  const decision = await authorize('home.put', principal, { communityId });
  if (!decision.ok) return decision;
  return refusedAsResult(() => putOnHome(decision.grant, {}));
}

/** home.remove for web. One that is not on Home is left as it is; the join stays either way. */
export async function takeOffHomeAs(principal: ActingPrincipal, communityId: Uuid): Promise<Result<{ changed: boolean }>> {
  const decision = await authorize('home.remove', principal, { communityId });
  if (!decision.ok) return decision;
  return refusedAsResult(() => takeOffHome(decision.grant));
}
