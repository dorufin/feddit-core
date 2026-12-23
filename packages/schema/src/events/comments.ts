import { type } from 'arktype';
import { Uuid } from '../ids.ts';

// Owned by lane D after G0.
const base = {
  v: '1',
  commentId: Uuid,
  postId: Uuid,
  authorId: Uuid,
  local: 'boolean',
} as const;

export const events = {
  /** `backfill`: a backfill brought it in from before the community was joined, so it is nobody's news. */
  'comment.created': type({ type: "'comment.created'", ...base, parentId: Uuid.or('null'), 'backfill?': 'true' }),
  'comment.updated': type({ type: "'comment.updated'", ...base }),
  'comment.deleted': type({ type: "'comment.deleted'", ...base }),
  /** The author's undo of their delete (a peer's Undo(Delete), or the author's own restore). */
  'comment.restored': type({ type: "'comment.restored'", ...base }),
};
