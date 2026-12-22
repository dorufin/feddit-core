import type { ActingPrincipal } from '@feddit-core/schema/authz';
import type { Uuid } from '@feddit-core/schema/ids';
import type { ActorRef } from '@feddit-core/schema/views';
import { eq } from 'drizzle-orm';
import { newRsaKeyPair } from '../actor-keys.ts';
import { adminReader } from '../authz/admin-read.ts';
import { authorize } from '../authz/authorize.ts';
import { markdown } from '../communities/fields.ts';
import { localInstance } from '../db/local-instance.ts';
import { db, type Queryable } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { insertPerson, personNameTaken } from '../identity/accounts.ts';
import { refusedAsResult, type Result } from '../identity/result.ts';
import { writeModlog } from '../modlog/write.ts';
import { defineMutation } from '../tx/mutation.ts';
import { Refused } from '../tx/refused.ts';
import { siteAccountId } from './site-account.ts';
import { siteAccount } from './tables.ts';

// The site account: a local Person with keys and no login, email or password, which joins communities
// for the site, so their posts arrive with no member following them. To other servers it is an
// ordinary person. Having no login keeps it out of sign-in, the account cap, NodeInfo and the admins;
// what the rest of the site refuses it (a ban, a deletion, a moderator's role, a notice, any act but
// following) answers `account.site`.

const profile =
  'This account follows communities for this site, so that their posts arrive here. Nobody signs in to it, and it does not post.';

/** Makes the site account. It stands for the site, so it holds a 16+ declaration: an admin may add a flagged community. */
export const createSiteAccount = defineMutation({
  action: 'home.account_create',
  emits: ['actor.created'],
  recheck: true,
  async run(t, grant, input: { keys: { publicKeyPem: string; privateKeyPem: string } }) {
    const { origin } = await localInstance(t.db);
    const { md, html } = markdown(profile, origin);
    let actorId: Uuid;
    try {
      actorId = await insertPerson(t.db, {
        name: grant.subject.name,
        userId: null,
        keys: input.keys,
        summaryMd: md,
        summaryHtml: html,
        // Not one of the people to find, here or in another server's directory.
        discoverable: false,
        indexable: false,
      });
    } catch (error) {
      if (personNameTaken(error)) throw new Refused('home.account_create', 'name.taken');
      throw error;
    }
    await t.db.insert(siteAccount).values({ actorId });
    const [actor] = await t.db.select({ apId: actors.apId }).from(actors).where(eq(actors.id, actorId));
    await writeModlog(t.db, grant, {
      community: null,
      target: { actorId, apId: actor!.apId },
      reason: null,
      details: { public: false },
    });
    await t.emit({ type: 'actor.created', v: 1, actorId, kind: 'Person', local: true });
    return { actorId };
  },
});

/** home.account_create for web: one account, once, under any valid free name (a reserved one too). */
export async function createSiteAccountAs(principal: ActingPrincipal, name: string): Promise<Result<{ account: ActorRef }>> {
  const decision = await authorize('home.account_create', principal, { name });
  if (!decision.ok) return decision;
  const keys = await newRsaKeyPair();
  return refusedAsResult(async () => {
    await createSiteAccount(decision.grant, { keys });
    return { account: (await siteAccountRef(db()))! };
  });
}

async function siteAccountRef(q: Queryable): Promise<ActorRef | null> {
  const id = await siteAccountId(q);
  if (!id) return null;
  const [row] = await q
    .select({
      id: actors.id,
      apId: actors.apId,
      kind: actors.kind,
      name: actors.name,
      displayName: actors.displayName,
      local: actors.local,
    })
    .from(actors)
    .where(eq(actors.id, id));
  return row ? { ...row, handle: row.name } : null;
}

/** The site account, null while there is none; for an admin only (adminReader). */
export async function readSiteAccount(viewer: ActingPrincipal | null, q: Queryable = db()): Promise<Result<{ account: ActorRef | null }>> {
  const allowed = await adminReader(viewer, q);
  if (!allowed.ok) return allowed;
  return { ok: true, account: await siteAccountRef(q) };
}
