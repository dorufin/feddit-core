import { type } from 'arktype';
import { Uuid } from '../ids.ts';

// The communities on Home (core home/). The modlog rows they name are for admins only.
export const events = {
  /** An admin put a remote community on Home, or took it off. */
  'home.changed': type({
    type: "'home.changed'",
    v: '1',
    communityId: Uuid,
    onHome: 'boolean',
    actorId: Uuid,
    modlogId: Uuid,
  }),
  /** An admin asked to add a list of addresses to Home; the worker takes it from there. */
  'home.add_requested': type({
    type: "'home.add_requested'",
    v: '1',
    addId: Uuid,
    lines: 'number.integer > 0',
    actorId: Uuid,
    modlogId: Uuid,
  }),
  /** Every line of the list has ended. */
  'home.add_finished': type({ type: "'home.add_finished'", v: '1', addId: Uuid }),
};
