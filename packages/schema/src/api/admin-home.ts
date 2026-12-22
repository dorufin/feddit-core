import { type } from 'arktype';
import { CommunityRef, PersonRef } from './refs.ts';
import { Id, listQuery, Page, Timestamp } from './wire.ts';

// /api/v1/admin/communities, /api/v1/admin/home and /api/v1/admin/site-account: the communities this
// site knows, which of them Home shows while the setting home.shows is 'chosen', adding more by
// address, and the account the site follows them with.

export const AdminCommunity = CommunityRef.merge({
  /** Chosen for Home: every community on this site, and the remote ones an admin put there. Home itself follows home.shows. */
  onHome: 'boolean',
  /** People here who joined; the site's own account is not counted. */
  members: 'number.integer >= 0',
  lastPostAt: Timestamp.or('null'),
  /** Whether the site's account has joined it: waiting until the community's server accepts. */
  joinedBySite: "'yes' | 'waiting' | 'no'",
  /** When the site asked to join, while it waits. */
  askedAt: Timestamp.or('null'),
  /** An admin removed it from this site. */
  removed: 'boolean',
  /** Why (for admins alone), which admin (null once their account is gone) and when; null while it is not removed. */
  removal: type({ reason: 'string | null', by: 'string | null', at: Timestamp }).or('null'),
});
export type AdminCommunity = typeof AdminCommunity.infer;

/** A page of the communities, most members first, and with the first page how many each `show` holds under the same `q`. */
export const AdminCommunityList = Page(AdminCommunity).merge({
  /** Null on a later page (a request with a cursor). */
  counts: type({
    all: 'number.integer >= 0',
    home: 'number.integer >= 0',
    off: 'number.integer >= 0',
    removed: 'number.integer >= 0',
    /** The ones on this site, all of them in `home`. */
    local: 'number.integer >= 0',
  }).or('null'),
});

export const AdminCommunityQuery = type({
  '+': 'reject',
  ...listQuery,
  /** Part of a name, a title or a name@host. */
  'q?': 'string <= 300',
  'show?': type("'all' | 'home' | 'off' | 'removed'").describe('all (the default) leaves out removed ones; off is remote and not on Home'),
});

export const AdminCommunityParams = type({ '+': 'reject', id: Id });

export const HomeAddBody = type({
  '+': 'reject',
  addresses: type('string <= 200000').describe(
    'one community (!name@host, name@host or an https link), or up to 500, one a line; what follows an address on its line is ignored',
  ),
});

export const HomeAddLine = type({
  address: 'string',
  /**
   * queued and looking: not done yet (with a reason: its server did not answer, and is asked again).
   * joined: on Home, and its server accepted. waiting: on Home, and its server has not accepted yet.
   * already: it was on Home. removed: an admin removed it from this site. failed: see reason.
   */
  state: "'queued' | 'looking' | 'joined' | 'waiting' | 'already' | 'not_found' | 'not_community' | 'removed' | 'failed'",
  /** A reason code, and the same in words. */
  reason: 'string | null',
  detail: 'string | null',
  community: CommunityRef.or('null'),
});

/** A list being added, readable until a week after its last line ended. */
export const HomeAdd = type({
  id: Id,
  createdAt: Timestamp,
  /** When the last line ended; null while the list is worked on. */
  finishedAt: Timestamp.or('null'),
  total: 'number.integer >= 0',
  done: 'number.integer >= 0',
  lines: HomeAddLine.array(),
});

/** The account this site follows communities with; null until an admin makes it. */
export const SiteAccount = type({ account: PersonRef.or('null') });

export const SiteAccountBody = type({
  '+': 'reject',
  name: type('string <= 300').describe('the account name, chosen once: any valid free name, a reserved one too'),
});
