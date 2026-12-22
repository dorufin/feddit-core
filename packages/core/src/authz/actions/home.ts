import { ACTOR_NAME } from '@feddit-core/schema/actor-urls';
import type { Uuid } from '@feddit-core/schema/ids';
import { and, eq, sql } from 'drizzle-orm';
import { actors } from '../../db/tables/actors.ts';
import { siteAccountId } from '../../home/site-account.ts';
import { homeCommunities } from '../../home/tables.ts';
import { instanceBlocked } from '../../peers/gate.ts';
import { allow, deny, type PolicyRequest } from '../policy.ts';
import { communityDenial, communityState } from '../state.ts';
import { accountsLock } from './identity.ts';
import { denyUnlessAdmin } from './settings.ts';

// Which remote communities are on Home, and the account the site follows them with (core home/).
// Only an admin with two-factor decides; the worker's own steps (claiming and ending a line of a
// list) are the scheduled system job's, and each community it finds is put on Home as the admin
// who asked, so a list stops with their rights.

const admin = async (request: PolicyRequest<unknown>) =>
  (await denyUnlessAdmin(request.principal, request.db, request.lock)) ?? allow({ kind: 'site-admin', actorId: request.principal.actorId });

const scheduled = async ({ principal }: PolicyRequest<unknown>) =>
  principal.kind === 'system' && principal.job === 'scheduled'
    ? allow({ kind: 'system', actorId: principal.actorId, job: 'scheduled', ref: null })
    : deny('auth.required');

/** An admin, and a remote community that may be on Home: open, on a server this one does not block. */
const onHome = async (request: PolicyRequest<{ communityId: Uuid }>) => {
  const decided = await admin(request);
  if (!decided.ok) return decided;
  const community = await communityState(request, request.subject.communityId);
  if (!community) return deny('target.not_found');
  const closed = communityDenial(community);
  if (closed) return closed;
  if (community.local) return deny('home.always');
  return (await instanceBlocked(request.db, community.apId)) ? deny('instance.blocked') : decided;
};

export const policies = {
  /** One account, made once, under any valid free name: an admin may use a reserved or disallowed one, as for account.create. */
  'home.account_create': async (request: PolicyRequest<{ name: string }>) => {
    const { subject, db, lock } = request;
    const decided = await admin(request);
    if (!decided.ok) return decided;
    if (lock) await db.execute(accountsLock);
    if (await siteAccountId(db)) return deny('site_account.exists');
    if (!ACTOR_NAME.test(subject.name)) return deny('name.invalid');
    const [named] = await db
      .select({ id: actors.id })
      .from(actors)
      .where(and(eq(actors.local, true), sql`lower(${actors.name}) = ${subject.name.toLowerCase()}`));
    return named ? deny('name.taken') : decided;
  },

  /** An admin puts a remote community on Home. */
  'home.put': onHome,

  /** An admin takes a remote community off Home, a removed or deleted one too (so restoring it does not put it back). */
  'home.remove': async (request: PolicyRequest<{ communityId: Uuid }>) => {
    const decided = await admin(request);
    if (!decided.ok) return decided;
    const community = await communityState(request, request.subject.communityId);
    if (!community) return deny('target.not_found');
    return community.local ? deny('home.always') : decided;
  },

  /** An admin has the site ask to join a community again: a remote one that may be put on Home, and is on it. */
  'home.join': async (request: PolicyRequest<{ communityId: Uuid }>) => {
    const decided = await onHome(request);
    if (!decided.ok) return decided;
    const [row] = await request.db
      .select({ id: homeCommunities.communityId })
      .from(homeCommunities)
      .where(eq(homeCommunities.communityId, request.subject.communityId));
    return row ? decided : deny('home.not_on_home');
  },

  /** An admin asks to add a list; the site must have the account that will join its communities. */
  'home.add': async (request: PolicyRequest<object>) => {
    const decided = await admin(request);
    if (!decided.ok) return decided;
    return (await siteAccountId(request.db)) ? decided : deny('site_account.missing');
  },
  'home.add_claim': scheduled as (request: PolicyRequest<object>) => ReturnType<typeof scheduled>,
  'home.add_settle': scheduled as (request: PolicyRequest<{ addId: Uuid; position: number }>) => ReturnType<typeof scheduled>,
};
