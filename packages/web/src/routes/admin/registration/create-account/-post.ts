import { createAccountAs } from '@feddit-core/core/identity/create';
import { putFlash } from '@feddit-core/core/identity/flash';
import { type } from 'arktype';
import { forbidden, formSession, principalOf, readForm, sameOrigin, wantsJson } from '../../../../server/auth.ts';
import { asFormError } from '../../../auth/-ui/errors.ts';
import { Created, createAccountPath, refusedField, Typed } from './-shared.ts';

// POST /admin/registration/create-account: an admin makes an account for someone. The dialog asks for JSON and
// gets { created } or { error }, keeping what was typed itself. The page without scripts gets a 303 back, and what
// it shows next, the account made or the refusal with what was typed, comes in the session's flash
// (identity/flash.ts): the name and the address are never put in an address.

const Body = type({ username: 'string', email: 'string', 'ageConfirmed?': 'string' });

/** The flash that carries a plain post's outcome to the page, once. */
export const OUTCOME = 'create-account';
export const Outcome = type({ created: Created }).or({ error: 'string', typed: Typed });

export async function handleCreateAccountPost(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return forbidden();
  const { session, reply } = await formSession(request);
  if (!session) return reply({ redirect: `/auth/sign-in?redirect=${encodeURIComponent(createAccountPath)}` });
  const body = Body(await readForm(request));
  if (body instanceof type.errors) return reply({ error: 'form.invalid', back: createAccountPath });
  const typed: Typed = { username: body.username.trim(), email: body.email.trim(), ageConfirmed: body.ageConfirmed !== undefined };
  const toPage = async (outcome: typeof Outcome.infer) => {
    await putFlash(session.sessionId, OUTCOME, JSON.stringify(outcome));
    return reply({ redirect: createAccountPath });
  };

  const { username: name, email, ageConfirmed } = typed;
  const made = await createAccountAs(principalOf(session.view), { name, email, ageConfirmed });
  if (!made.ok) {
    const error = asFormError(made.reason) ?? 'generic';
    // A refusal about no field (not an admin, no two-factor) has nothing to correct in the form.
    return refusedField(error) && !wantsJson(request) ? toPage({ error, typed }) : reply({ error, back: createAccountPath });
  }
  const created: Created = { name, email };
  if (!wantsJson(request)) return toPage({ created });
  const headers = new Headers();
  for (const cookie of session.setCookies) headers.append('set-cookie', cookie);
  return Response.json({ created }, { headers });
}
