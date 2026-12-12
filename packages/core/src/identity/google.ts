import type { Uuid } from '@feddit-core/schema/ids';
import { generateRandomString } from 'better-auth/crypto';
import { google } from 'better-auth/social-providers';
import { type } from 'arktype';
import { eq } from 'drizzle-orm';
import { authUser } from '../db/tables/auth.ts';
import { writer, type WriteTx } from '../db/write.ts';
import { logLine } from '../log-line.ts';
import { confirmAction, type Confirmation } from './action-code.ts';
import { putRow, randomId, takeRow } from './codes.ts';
import { clearOwnCookie, readOwnCookie, setOwnCookie } from './cookies.ts';
import { googleOwner, hasGoogle, linkGoogle, lockGoogleLinks } from './google-links.ts';
import { idTokenClaims } from './google-token.ts';
import { localHandles } from './handles.ts';
import { settleProof, type Proven } from './proven.ts';
import { attempt } from './throttle.ts';

// Continue with Google, from our own routes (better-auth's socialProviders would create users and
// sessions past register's gates and two-factor). Off unless GOOGLE_CLIENT_ID and
// GOOGLE_CLIENT_SECRET are both set. Our own state row (state, PKCE verifier, intent, invite,
// redirect, and for a link the session) is bound to the browser by the signed google_state
// cookie; the return exchanges the code (validateAuthorizationCode) and reads the claims of the
// ID token that exchange returned: sub, email, email_verified, name. Linked accounts are
// auth_account rows (google-links.ts).

/** Google's return, under the instance origin: the redirect URI to register with Google. */
export const googleReturnPath = '/auth/google/return';
const STATE_SECONDS = 10 * 60;
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

export type GoogleProvider = Pick<ReturnType<typeof google>, 'createAuthorizationURL' | 'validateAuthorizationCode'>;
type GoogleSetup = { clientId: string; provider: GoogleProvider };

declare global {
  // On globalThis like the mail transport: the web build carries two copies of this module.
  var fedditCoreGoogle: GoogleSetup | null | undefined;
}

/** Replaces the provider (tests: a stub, so no test reaches Google); undefined goes back to the environment. */
export function useGoogleProvider(setup: GoogleSetup | null | undefined): void {
  globalThis.fedditCoreGoogle = setup;
}

function setup(): GoogleSetup | null {
  if (globalThis.fedditCoreGoogle !== undefined) return globalThis.fedditCoreGoogle;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return (globalThis.fedditCoreGoogle = clientId && clientSecret ? { clientId, provider: google({ clientId, clientSecret }) } : null);
}

/** Whether the instance offers Google (both variables set): the pages show the button only then. */
export const googleEnabled = () => setup() !== null;

const State = type({
  verifier: 'string',
  intent: "'sign-in' | 'link'",
  invite: 'string | null',
  redirect: 'string | null',
  /** For a link: the account and the session that started it. */
  userId: 'string | null',
  sessionId: 'string | null',
});

const identifier = (state: string) => `feddit-core-google:${state}`;

export type GoogleStart = { ip: string | null; redirect?: string | null } & (
  | { intent: 'sign-in'; invite?: string | null }
  /** Linking from settings: confirmed like a password change (the password, or the link-google action code). */
  | { intent: 'link'; userId: Uuid; sessionId: Uuid; confirmation: Confirmation }
);

export type GoogleStartRefusal = 'google.failed' | 'rate.limited' | 'password.wrong' | 'code.invalid' | 'code.expired';

/** Where to send the browser at Google, and the google_state cookie (10 minutes). google.failed: Google is off. */
export async function startGoogle(
  start: GoogleStart,
): Promise<{ ok: true; url: string; cookies: string[] } | { ok: false; reason: GoogleStartRefusal }> {
  const configured = setup();
  if (!configured) return { ok: false, reason: 'google.failed' };
  const link = start.intent === 'link' ? start : null;
  if (!(await attempt('google-start', { ip: start.ip, id: link?.userId })).allowed) return { ok: false, reason: 'rate.limited' };
  if (link) {
    const confirmed = await confirmAction({ ...link, action: 'link-google' });
    if (!confirmed.ok) return confirmed;
  }
  const state = randomId();
  const verifier = generateRandomString(64);
  const stored: typeof State.infer = {
    verifier,
    intent: start.intent,
    invite: start.intent === 'sign-in' ? start.invite?.trim() || null : null,
    redirect: start.redirect ?? null,
    userId: link?.userId ?? null,
    sessionId: link?.sessionId ?? null,
  };
  await writer().transaction((tx) => putRow(tx, identifier(state), stored, STATE_SECONDS));
  const { origin } = await localHandles();
  const url = await configured.provider.createAuthorizationURL({
    state,
    codeVerifier: verifier,
    redirectURI: new URL(googleReturnPath, origin).href,
  });
  return { ok: true, url: url.href, cookies: [await setOwnCookie('google_state', state, STATE_SECONDS)] };
}

export type GoogleRefusal =
  'google.cancelled' | 'google.failed' | 'google.unverified' | 'google.linked_elsewhere' | 'google.session_changed';

export type GoogleOutcome =
  | Proven
  | { kind: 'linked'; redirect: string | null; cookies: string[] }
  /** `redirect` and `invite`: the trip's, so a retry carries them; null when the trip's state was never read. */
  | { kind: 'refused'; reason: GoogleRefusal; redirect: string | null; invite: string | null; cookies: string[] };

/**
 * Google's return (the query of /auth/google/return). Sign-in: a linked Google account signs its
 * member in; otherwise its verified address does what an emailed proof does (proven.ts), and the
 * Google account is linked to the member it signs in, when that member has none and no two-factor
 * (a link made before two-factor is passed would be a way in that skipped it; they can link from
 * Security once signed in). Link: the
 * Google account is linked to the session's account, which must be the one that started.
 * `session`: the browser's signed-in session, if any.
 */
export async function finishGoogle({
  query,
  headers,
  session,
}: {
  query: { state?: string; code?: string; error?: string };
  headers: Headers;
  session: { userId: Uuid; sessionId: Uuid } | null;
}): Promise<GoogleOutcome> {
  const cookies = [await clearOwnCookie('google_state')];
  let trip: { redirect: string | null; invite: string | null } = { redirect: null, invite: null };
  const refused = (reason: GoogleRefusal): GoogleOutcome => ({ kind: 'refused', reason, ...trip, cookies });
  const configured = setup();
  const state = await readOwnCookie(headers, 'google_state');
  if (!configured || !state || state !== query.state) return refused(query.error ? 'google.cancelled' : 'google.failed');
  const value = await writer().transaction((tx) => takeRow(tx, identifier(state)));
  if (value === null) return refused('google.failed');
  const stored = State.assert(value);
  trip = { redirect: stored.redirect, invite: stored.invite };
  if (query.error || !query.code) return refused(query.error ? 'google.cancelled' : 'google.failed');

  const { origin } = await localHandles();
  let idToken: string | undefined;
  try {
    const tokens = await configured.provider.validateAuthorizationCode({
      code: query.code,
      codeVerifier: stored.verifier,
      redirectURI: new URL(googleReturnPath, origin).href,
    });
    idToken = tokens.idToken;
  } catch (error) {
    console.error(logLine(['Google code exchange failed:', error]));
    return refused('google.failed');
  }
  const claims = idTokenClaims(idToken);
  const audience = typeof claims?.aud === 'string' ? [claims.aud] : (claims?.aud ?? []);
  if (!claims || !idToken || !ISSUERS.has(claims.iss) || !audience.includes(configured.clientId)) return refused('google.failed');
  if (claims.email_verified !== true) return refused('google.unverified');
  const google = { sub: claims.sub, idToken };

  if (stored.intent === 'link') {
    if (!session || session.userId !== stored.userId || session.sessionId !== stored.sessionId) return refused('google.session_changed');
    const linked = await writer().transaction(async (tx) => {
      await lockGoogleLinks(tx);
      const owner = await googleOwner(tx, google.sub);
      if (owner && owner !== session.userId) return false;
      await linkGoogle(tx, session.userId, google);
      return true;
    });
    return linked ? { kind: 'linked', redirect: stored.redirect, cookies } : refused('google.linked_elsewhere');
  }

  const proven = await writer().transaction(async (tx): Promise<Proven> => {
    await lockGoogleLinks(tx);
    // A linked Google account signs its member in; it proves that account, not the address, so no pre-claim wipe.
    const owner = await googleOwner(tx, google.sub);
    if (owner) return { kind: 'member', userId: owner, wiped: false, redirect: stored.redirect, cookies: [] };
    const settled = await settleProof(tx, {
      email: claims.email,
      via: 'google',
      google: { ...google, name: claims.name ?? null },
      invite: stored.invite,
      redirect: stored.redirect,
    });
    // The member this address signs in gets this Google account linked, unless they have another one or two-factor
    // (read after settleProof: a pre-claim wipe turns it off).
    if (settled.kind === 'member' && !(await hasGoogle(tx, settled.userId)) && !(await twoFactorOn(tx, settled.userId)))
      await linkGoogle(tx, settled.userId, google);
    return settled;
  });
  return { ...proven, cookies: [...cookies, ...proven.cookies] };
}

async function twoFactorOn(tx: WriteTx, userId: Uuid): Promise<boolean> {
  const [user] = await tx.select({ on: authUser.twoFactorEnabled }).from(authUser).where(eq(authUser.id, userId));
  return user?.on === true;
}
