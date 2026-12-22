import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { authorize } from '../authz/authorize.ts';
import { db } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { authAccount, authSession, authUser } from '../db/tables/auth.ts';
import { outbox } from '../db/tables/outbox.ts';
import { inviteUses } from '../db/tables/site.ts';
import { writer } from '../db/write.ts';
import { REGISTRATION_CAP_KEY } from '../registration/settings.ts';
import { cookieJar } from '../testing/cookie-jar.ts';
import { truncateAll } from '../testing/db.ts';
import { seedAccount, seedLocalInstance, seedSetting, seedTwoFactor } from '../testing/seed-a.ts';
import { createAccount, createAccountAs } from './create.ts';
import { recordingTransport, useMailTransport } from './mail.ts';
import { proveByCode, requestEmailProof } from './proof.ts';
import { currentSession } from './session.ts';
import { completeSignIn } from './sign-in.ts';
import { ageDeclarations } from './tables.ts';

let mail: ReturnType<typeof recordingTransport>;

beforeEach(async () => {
  await truncateAll();
  await seedLocalInstance();
  mail = recordingTransport();
  useMailTransport(mail);
});
afterEach(() => useMailTransport(undefined));

const local = (actorId: string, siteRole: 'admin' | 'user' = 'admin') => ({ kind: 'local', actorId, siteRole }) as const;
const people = () => db().select({ id: actors.id }).from(actors).where(eq(actors.kind, 'Person'));
const person = { name: 'mira', email: 'mira@example.test', ageConfirmed: true };

async function seedAdmin() {
  const avery = await seedAccount('avery', { role: 'admin' });
  await seedTwoFactor(avery.userId);
  return avery;
}

/** Sign-up off and the cap already reached. */
async function closeSignUp() {
  await seedSetting('registration.enabled', false);
  await seedSetting(REGISTRATION_CAP_KEY, 1);
}

test('an admin makes an ordinary account under a reserved name, with sign-up off and the cap reached', async () => {
  const avery = await seedAdmin();
  await closeSignUp();
  const made = await createAccountAs(local(avery.actorId), { name: 'admin', email: ' Desk@Example.test ', ageConfirmed: true });
  if (!made.ok) throw new Error(made.reason);

  const [actor] = await db().select().from(actors).where(eq(actors.id, made.actorId));
  expect(actor).toMatchObject({ name: 'admin', kind: 'Person', local: true });
  const userId = actor!.userId!;
  const [user] = await db().select().from(authUser).where(eq(authUser.id, userId));
  expect(user).toMatchObject({ email: 'desk@example.test', emailVerified: false, role: 'user', twoFactorEnabled: false });
  expect(await db().select().from(authAccount).where(eq(authAccount.userId, userId))).toEqual([]);
  expect(await db().select().from(authSession).where(eq(authSession.userId, userId))).toEqual([]);
  expect(await db().select().from(inviteUses)).toEqual([]);
  expect(await db().select().from(ageDeclarations).where(eq(ageDeclarations.actorId, made.actorId))).toHaveLength(1);
  const events = await db().select({ payload: outbox.payload }).from(outbox).orderBy(outbox.id);
  expect(events.map(({ payload }) => payload)).toEqual([
    { type: 'actor.created', v: 1, actorId: made.actorId, kind: 'Person', local: true },
    { type: 'account.registered', v: 1, actorId: made.actorId, userId, inviteId: null, adminId: avery.actorId },
  ]);
});

test('an admin may give out a name on the disallowed list', async () => {
  const avery = await seedAdmin();
  await seedSetting('registration.disallowed_names', ['*mira*']);
  expect(await createAccountAs(local(avery.actorId), person)).toMatchObject({ ok: true });
});

test('a refusal has its exact reason and writes nothing', async () => {
  const avery = await seedAdmin();
  const plain = await seedAccount('plain', { role: 'admin' });
  const kim = await seedAccount('kim');
  const before = await people();
  const admin = local(avery.actorId);
  const cases: [string, ReturnType<typeof createAccountAs>][] = [
    ['name.invalid', createAccountAs(admin, { ...person, name: 'mira-k' })],
    ['name.taken', createAccountAs(admin, { ...person, name: 'KIM' })],
    ['email.invalid', createAccountAs(admin, { ...person, email: 'mira' })],
    ['email.taken', createAccountAs(admin, { ...person, email: 'Kim@example.test' })],
    ['age.declaration_required', createAccountAs(admin, { ...person, ageConfirmed: false })],
    ['auth.admin_required', createAccountAs(local(kim.actorId, 'user'), person)],
    // A session that still says admin after a demotion does not help.
    ['auth.admin_required', createAccountAs(local(kim.actorId), person)],
    ['admin.two_factor_required', createAccountAs(local(plain.actorId), person)],
  ];
  for (const [reason, attempt] of cases) expect(await attempt, reason).toEqual({ ok: false, reason });
  expect(await people()).toHaveLength(before.length);
  expect(await db().select().from(outbox)).toEqual([]);
});

test('an admin demoted after the decision makes no account; two at once for one name make one', async () => {
  const avery = await seedAdmin();
  const both = await Promise.all([
    createAccountAs(local(avery.actorId), person),
    createAccountAs(local(avery.actorId), { ...person, email: 'other@example.test' }),
  ]);
  expect(both.filter((made) => made.ok)).toHaveLength(1);
  expect(both.filter((made) => !made.ok)).toEqual([{ ok: false, reason: 'name.taken' }]);

  const decision = await authorize('account.create', local(avery.actorId), { ...person, name: 'lena', email: 'lena@example.test' });
  if (!decision.ok) throw new Error(decision.reason);
  await writer().update(authUser).set({ role: 'user' }).where(eq(authUser.id, avery.userId));
  const keys = { publicKeyPem: 'public', privateKeyPem: 'private' };
  await expect(createAccount(decision.grant, { keys })).rejects.toMatchObject({ reason: 'auth.admin_required' });
  expect(await people()).toHaveLength(2);
});

test('its owner signs in with an emailed code while sign-up is off: the address is verified, and nothing is said to be removed', async () => {
  const avery = await seedAdmin();
  await closeSignUp();
  const made = await createAccountAs(local(avery.actorId), person);
  if (!made.ok) throw new Error(made.reason);

  const asked = await requestEmailProof({ input: person.email, ip: null, purpose: 'sign-in' });
  if (!asked.ok) throw new Error(asked.reason);
  await vi.waitFor(() => expect(mail.sent).toHaveLength(1));
  expect(mail.sent[0]).toMatchObject({ to: person.email, subject: 'Sign in to a.feddit-core.test' });
  const code = /^\d{6}$/m.exec(mail.sent[0]!.text)![0];
  const proven = await proveByCode({ headers: cookieJar(asked.cookies).headers(), code, ip: null });
  if (proven.kind !== 'member') throw new Error(proven.kind);
  expect(proven.wiped).toBe(false);
  const [user] = await db().select().from(authUser).where(eq(authUser.id, proven.userId));
  expect(user).toMatchObject({ emailVerified: true, role: 'user' });

  const signedIn = await completeSignIn(proven.userId, new Headers());
  if (!signedIn.ok) throw new Error(signedIn.reason);
  expect(signedIn.twoFactor).toBe(false);
  expect((await currentSession(cookieJar(signedIn.cookies).headers()))?.view.name).toBe('mira');
});
