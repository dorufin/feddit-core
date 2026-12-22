import { type } from 'arktype';
import { Uuid } from '../ids.ts';

// Owned by lane COMM. The NSFW gate's 16+ declaration (a signed-in person who has none yet
// declares one on the gate page). Nothing consumes it: the age_declarations row is the fact.
// A community's removal is read by the edge purge (core's edge/takedowns.ts).
export const events = {
  /** A local person declared they are 16 or older; emitted only when the declaration row was new. */
  'age.declared': type({ type: "'age.declared'", v: '1', actorId: Uuid }),
  /**
   * A site admin removed a community from this site (removed true) or restored it (false). The
   * reason is for admins only, so it is in community_removals alone, never here or in the modlog.
   */
  'community.removed': type({
    type: "'community.removed'",
    v: '1',
    communityId: Uuid,
    adminId: Uuid,
    modlogId: Uuid,
    removed: 'boolean',
  }),
};
