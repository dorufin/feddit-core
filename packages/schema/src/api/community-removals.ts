import { type } from 'arktype';
import { reasonMax } from './mod.ts';

/** POST /admin/communities/{id}/remove: why, for the site's admins only. A blank reason is none. */
export const RemoveCommunityBody = type({ '+': 'reject', 'reason?': `string <= ${reasonMax}` });
