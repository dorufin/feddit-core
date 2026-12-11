import { type } from 'arktype';
import { Uuid } from '../ids.ts';
import { PersonRef } from './refs.ts';
import { Timestamp } from './wire.ts';

// /api/v1/admin/bans: the site bans in force, the person a ban would take, and ban and unban.

export const SiteBan = type({
  person: PersonRef,
  reason: 'string | null',
  bannedBy: PersonRef.or('null'),
  /** Banned here, or a ban another server sent. */
  source: "'local' | 'remote'",
  removeContent: 'boolean',
  createdAt: Timestamp,
  /** Null for a permanent ban. */
  expiresAt: Timestamp.or('null'),
});

export const SiteBanList = type({ items: SiteBan.array() });

export const BanCandidateQuery = type({ '+': 'reject', handle: '0 < string <= 300' });

/** The person (or bot) a handle names, what a ban that removes their content would remove, and whether a ban is in force. */
export const BanCandidate = type({
  person: PersonRef,
  counts: { posts: 'number.integer >= 0', comments: 'number.integer >= 0' },
  banned: 'boolean',
});

export const SiteBanBody = type({
  '+': 'reject',
  person: Uuid,
  /** Required, as the ban form requires it. */
  reason: type(/\S/).and('string <= 10000'),
  /** Show the reason in the public modlog; off unless asked, as on the form. */
  'public?': 'boolean',
  /** In the future; null or absent for a permanent ban. */
  'expiresAt?': Timestamp.or('null'),
  /** Also remove the person's posts and comments. */
  'removeContent?': 'boolean',
});

export const SiteBanParams = type({ '+': 'reject', person: Uuid });

export const SiteUnbanQuery = type({ '+': 'reject', 'reason?': 'string <= 2000', 'public?': 'boolean' });
