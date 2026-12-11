import { eq } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { siteBans } from '../bans/tables.ts';
import { db } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import { authSession, authUser } from '../db/tables/auth.ts';
import { writer } from '../db/write.ts';
import { cookieJar } from '../testing/cookie-jar.ts';
import { truncateAll } from '../testing/db.ts';
import { seedAccount, seedLocalInstance, seedTwoFactor, totpCode } from '../testing/seed-a.ts';
import { auth } from './auth.ts';
import { sessionPassedTwoFactor } from './second-factor.ts';
import { currentSession } from './session.ts';
import { completeSignIn } from './sign-in.ts';

beforeEach(async () => {
  await truncateAll();
  await seedLocalInstance();
});

const browser = { 'user-agent': 'Mozilla/5.0 Firefox/132.0', 'x-forwarded-for': '203.0.113.7' };

test('a member without two-factor gets a session at once', async () => {
  const mira = await seedAccount('mira');
  const signedIn = await completeSignIn(mira.userId, new Headers(browser));
  if (!signedIn.ok) throw new Error(signedIn.reason);
  expect(signedIn.twoFactor).toBe(false);
  const session = await currentSession(cookieJar(signedIn.cookies).headers());
  expect(session?.view.userId).toBe(mira.userId);
  const [row] = await db().select().from(authSession).where(eq(authSession.userId, mira.userId));
  expect(row).toMatchObject({ ipAddress: '203.0.113.7', userAgent: browser['user-agent'] });
  expect(await sessionPassedTwoFactor(session!.sessionId)).toBe(false);
});

test("two-factor: the hand-off is better-auth's own challenge, so verifyTOTP finishes it and marks the session", async () => {
  const other = await seedAccount('other');
  const mira = await seedAccount('mira', { role: 'admin' });
  const { secret } = await seedTwoFactor(mira.userId);
  // The browser is still signed in as someone else: the hand-off must clear that session cookie,
  // or verifyTOTP would take the request as that session confirming a setup.
  const before = await completeSignIn(other.userId, new Headers(browser));
  if (!before.ok) throw new Error(before.reason);
  const jar = cookieJar(before.cookies);

  const handOff = await completeSignIn(mira.userId, jar.headers(browser));
  if (!handOff.ok) throw new Error(handOff.reason);
  expect(handOff.twoFactor).toBe(true);
  jar.apply(handOff.cookies);
  expect(jar.has('session_token')).toBe(false);
  expect(jar.has('two_factor')).toBe(true);
  expect(await db().select().from(authSession).where(eq(authSession.userId, mira.userId))).toEqual([]);

  const { headers } = await (
    await auth()
  ).api.verifyTOTP({ body: { code: totpCode(secret) }, headers: jar.headers(browser), returnHeaders: true });
  jar.apply(headers.getSetCookie());
  const session = await currentSession(jar.headers());
  expect(session?.view.userId).toBe(mira.userId);
  expect(await sessionPassedTwoFactor(session!.sessionId)).toBe(true);
  expect(session?.view.siteRole).toBe('admin');
});

test('refuses what a password sign-in cannot reach: no account, no actor, a deleted actor; a site ban signs in', async () => {
  const gone = await seedAccount('gone');
  await writer().update(actors).set({ deletedAt: new Date() }).where(eq(actors.id, gone.actorId));
  expect(await completeSignIn(gone.userId, new Headers())).toEqual({ ok: false, reason: 'target.deleted' });

  const orphan = await seedAccount('orphan');
  await writer().update(actors).set({ userId: null }).where(eq(actors.id, orphan.actorId));
  expect(await completeSignIn(orphan.userId, new Headers())).toEqual({ ok: false, reason: 'target.not_found' });

  await writer().delete(authUser).where(eq(authUser.id, orphan.userId));
  expect(await completeSignIn(orphan.userId, new Headers())).toEqual({ ok: false, reason: 'target.not_found' });

  const banned = await seedAccount('banned');
  await writer().insert(siteBans).values({ actorId: banned.actorId, source: 'local' });
  expect(await completeSignIn(banned.userId, new Headers())).toMatchObject({ ok: true, twoFactor: false });
  expect(await db().select().from(authSession).where(eq(authSession.userId, gone.userId))).toEqual([]);
});
