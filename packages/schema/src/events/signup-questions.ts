import { type } from 'arktype';
import { Uuid } from '../ids.ts';

export const events = {
  /** An admin added, edited, moved or removed a sign-up question; the modlog row (public: false) holds what changed. */
  'signup.questions_changed': type({
    type: "'signup.questions_changed'",
    v: '1',
    questionId: Uuid,
    change: "'added' | 'edited' | 'moved' | 'removed'",
    actorId: Uuid,
    modlogId: Uuid,
  }),
};
