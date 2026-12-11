import type { Uuid } from '@feddit-core/schema/ids';
import { auth, authErrorCode } from './auth.ts';
import type { SignInRefusal } from './sign-in-plugin.ts';

export type { SignInRefusal } from './sign-in-plugin.ts';

export type SignedIn = {
  ok: true;
  /** Set-Cookie values: the session cookie, or for two-factor the challenge cookie (and the session cookie cleared). */
  cookies: string[];
  /** The account has two-factor on: send the person to /auth/two-factor, which finishes the sign-in. */
  twoFactor: boolean;
};

const refusals: ReadonlySet<string> = new Set<SignInRefusal>(['target.not_found', 'target.deleted']);
const isRefusal = (code: string | undefined): code is SignInRefusal => code !== undefined && refusals.has(code);

/**
 * Signs `userId` in after a proof that was not a password (an emailed code or link, Google, a
 * passwordless sign-up), through the server-only endpoint of sign-in-plugin.ts. `headers` are the
 * browser's (forwardedHeaders): the session records their device and address. Refuses the
 * accounts a password sign-in cannot reach (signInState).
 */
export async function completeSignIn(userId: Uuid, headers: Headers): Promise<SignedIn | { ok: false; reason: SignInRefusal }> {
  try {
    const { headers: answer, response } = await (await auth()).api.completeSignIn({ body: { userId }, headers, returnHeaders: true });
    return { ok: true, cookies: answer.getSetCookie(), twoFactor: response.twoFactor };
  } catch (error) {
    const code = authErrorCode(error);
    if (isRefusal(code)) return { ok: false, reason: code };
    throw error;
  }
}
