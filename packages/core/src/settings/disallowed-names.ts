import { disallowedBy } from '@feddit-core/schema/disallowed-names';
import type { Queryable } from '../db/read.ts';
import { readSetting } from './read.ts';

/**
 * Whether the admins disallow `name` (registration.disallowed_names) for people who sign up and
 * communities members make. Read without a lock: a sign-up in flight while the list is saved may still
 * finish, as one a moment earlier would have.
 */
export const isDisallowedName = async (name: string, q: Queryable): Promise<boolean> =>
  disallowedBy(name, await readSetting('registration.disallowed_names', q)) !== undefined;
