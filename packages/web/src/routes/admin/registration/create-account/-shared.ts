import { type } from 'arktype';
import { adminPaths } from '../../../../shell/paths.ts';
import type { FormError } from '../../../auth/-ui/errors.ts';

// What Create account's POST (-post.ts), its page (index.tsx) and its dialog (-dialog.tsx) share, with nothing
// of the server's, so the browser bundle never pulls that in.

export const createAccountPath = `${adminPaths.registration}/create-account`;

/** The account just made: its name, and the address the admin typed, for the message they send on. */
export const Created = type({ name: 'string', email: 'string' });
export type Created = typeof Created.infer;

export const Typed = type({ username: 'string', email: 'string', ageConfirmed: 'boolean' });
export type Typed = typeof Typed.infer;

/** The field a refusal is about, by its name in the form; undefined for one about none of them. */
export function refusedField(error: FormError): keyof Typed | undefined {
  if (error.startsWith('name.')) return 'username';
  if (error.startsWith('email.')) return 'email';
  return error === 'age.declaration_required' ? 'ageConfirmed' : undefined;
}
