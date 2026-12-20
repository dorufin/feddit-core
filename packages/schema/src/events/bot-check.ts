import { type } from 'arktype';
import { Uuid } from '../ids.ts';

// Owned by lane BOTCHECK.
export const events = {
  /** The sign-up bot check's stored configuration changed (identity/bot-check/config.ts); the modlog row (public: false) holds what changed, never a key. */
  'settings.bot_check_changed': type({ type: "'settings.bot_check_changed'", v: '1', actorId: Uuid, modlogId: Uuid }),
};
