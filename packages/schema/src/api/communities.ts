import { type } from 'arktype';
import { Body } from './posts.ts';
import { CommunityRef, PersonRef } from './refs.ts';
import { listQuery, Timestamp } from './wire.ts';

// Communities as the read operations answer them (posts.ts states the rules for absent values).

/** A row of the directory (GET /communities), with the figures this server keeps. */
export const CommunityListing = CommunityRef.merge({
  /** Plain text from the start of the description. */
  'excerpt?': 'string',
  sensitive: 'boolean',
  nsfl: 'boolean',
  /** People on this server who joined. */
  subscribers: 'number.integer >= 0',
  /** Authors of the last 7 days' posts held here that the caller is shown. */
  activeAuthors: 'number.integer >= 0',
  /** When this server last fetched a remote community; left out for a local one. */
  'refreshedAt?': Timestamp,
});

/**
 * The directory's query, as its page has it: local or all, the four orders and a search of names
 * and titles. A viewer the site cannot show NSFW communities to sees none, and the API never can
 * (no age declaration reaches it), so there is no NSFW choice.
 */
export const DirectoryQuery = type({
  '+': 'reject',
  ...listQuery,
  'scope?': "'all' | 'local'",
  'sort?': "'subscribers' | 'active' | 'newest' | 'name'",
  'q?': 'string <= 100',
});

/** One community (GET /communities/{id}, /communities/lookup). */
export const Community = CommunityRef.merge({
  /** The community's address on its home server. */
  apId: 'string',
  /** The sidebar. */
  'description?': Body,
  /** Absolute addresses as the site serves them; left out where it would load none. */
  'icon?': 'string',
  'banner?': 'string',
  sensitive: 'boolean',
  nsfl: 'boolean',
  /** Only the community's moderators may post. */
  postingRestricted: 'boolean',
  subscribers: 'number.integer >= 0',
  /** The posts held here that the community lists for the caller. */
  postCount: 'number.integer >= 0',
  createdAt: Timestamp,
  'refreshedAt?': Timestamp,
  /** ISO 639 codes. */
  languages: 'string[]',
  rules: type({ title: 'string', 'body?': Body }).array(),
});
export type Community = typeof Community.infer;

/** A community lookup by `name@host` (a local community's bare name also finds it). */
export const HandleQuery = type({ '+': 'reject', handle: '0 < string <= 300' });

/**
 * A moderator as the community's page lists them: `state` is how far this server trusts the row
 * (local; a remote one confirmed by its home and still fresh, stale, or never confirmed).
 */
export const CommunityModerator = type({
  person: PersonRef,
  role: "'owner' | 'moderator'",
  state: "'local' | 'fresh' | 'stale' | 'unknown'",
  /** When this server first listed them. */
  since: Timestamp,
  /** When the community's home last confirmed a remote row. */
  'verifiedAt?': Timestamp,
});
