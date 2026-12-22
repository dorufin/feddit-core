import { type, type Type } from 'arktype';
import { defaultBanner, SiteBanner } from './banner.ts';
import { DISALLOWED_NAMES_MAX } from './disallowed-names.ts';

/** The brand packs checked in with the app (one folder each in packages/ui/src/brand/). */
export const brandPacks = ['feddit'] as const;
/** `site.brand`: a brand pack, or '' for none (Mux UI's own palette and the site name as text). */
export const SiteBrand = type.enumerated('', ...brandPacks);
export type SiteBrand = typeof SiteBrand.infer;

/** `home.shows`: every community this site receives posts from, or this site's own and the remote ones admins put on Home (core home/). */
export const HomeShows = type.enumerated('everything', 'chosen');
export type HomeShows = typeof HomeShows.infer;

// The site settings key contract. Anyone may read; only lane ADM's admin settings service
// writes (c/settings). A missing row means the default below.
const definitions = {
  /** Kill switch for sign-up, invites included. */
  'registration.enabled': { schema: type('boolean'), default: true },
  /** Kill switch for the remote-media proxy and link previews. */
  'remote_media.enabled': { schema: type('boolean'), default: true },
  /** Kill switch for inbound federation: the inbox answers 503 with Retry-After. */
  'inbox.enabled': { schema: type('boolean'), default: true },
  /** Image uploads stay off until M26 scanning is live (decision 4). */
  'uploads.enabled': { schema: type('boolean'), default: false },
  /**
   * Whether members with two-factor on may create communities (up to the cap in core's
   * communities/member-create.ts). Off stops new member creates only; site admins always may.
   */
  'communities.member_create': { schema: type('boolean'), default: false },
  /** Cap on registered accounts: local people with a login who have not deleted it. Sign-up refuses at the cap. */
  'registration.cap': { schema: type('number.integer >= 0'), default: 25 },
  /** Patterns (disallowed-names.ts) for names nobody may sign up with or give a community they make. Site admins may. */
  'registration.disallowed_names': { schema: type('string[]').atMostLength(DISALLOWED_NAMES_MAX), default: [] },
  /** Instances (lowercase domains, as in instances.domain) whose modlog reasons the public modlog shows. */
  'modlog.trusted_instances': { schema: type('string[]'), default: [] },
  /** The instance's name: the sidebar brand, page titles and /about. Empty shows the host instead. */
  'site.name': { schema: type('string <= 40'), default: '' },
  /** A plain-text description for /about and the meta description. */
  'site.description': { schema: type('string <= 500'), default: '' },
  /** The operator's details, filled into the legal pages when they are published. */
  'operator.name': { schema: type('string <= 120'), default: '' },
  'operator.address': { schema: type('string <= 300'), default: '' },
  'operator.jurisdiction': { schema: type('string <= 80'), default: '' },
  /** Who the operator is, as the terms say it: "an individual resident in …", or a company and where it is registered. */
  'operator.description': { schema: type('string <= 120'), default: '' },
  /** Where the application and database run: the hosting provider and its country. */
  'operator.hosting': { schema: type('string <= 200'), default: '' },
  /** Where the archive of a previous instance is kept until it is deleted (the privacy policy). */
  'operator.archive_location': { schema: type('string <= 200'), default: '' },
  /** The operator's own laws, as the legal pages cite them (Markdown): whether its privacy law applies, a paragraph. */
  'legal.privacy_law_coverage': { schema: type('string <= 2000'), default: '' },
  /** The online-safety law behind the moderation policy's removal deadlines, such as a link to the act. */
  'legal.online_safety_law': { schema: type('string <= 300'), default: '' },
  /** Where people can complain to the online-safety regulator, such as the regulator's name linked to its form. */
  'legal.online_safety_regulator': { schema: type('string <= 300'), default: '' },
  /** The regulator's view of self-declared age, as a clause the under-16 policy quotes. */
  'legal.age_assurance_guidance': { schema: type('string <= 300'), default: '' },
  /** The age-restriction law the under-16 policy cites, such as a link to its section. */
  'legal.age_restriction_law': { schema: type('string <= 300'), default: '' },
  /** The published contact point (legal pages, the statement of reasons' review route). */
  'contact.email': { schema: type("string.email | ''"), default: '' },
  /** Kill switch for new posts and comments by local people; remote content keeps arriving. */
  'posting.enabled': { schema: type('boolean'), default: true },
  /** The most posts one account may create from the website in an hour (a fixed window); the posting switch stops all of them. */
  'posting.per_hour': { schema: type('1 <= number.integer <= 1000'), default: 30 },
  /** Minutes one account waits after a post made from the website before the next; 0 is no wait. */
  'posting.wait_minutes': { schema: type('0 <= number.integer <= 60'), default: 2 },
  /** Kill switch for outbound federation: deliveries stay pending until it is on again. */
  'delivery.enabled': { schema: type('boolean'), default: true },
  /** Whether posts marked sensitive (NSFW) are stored when they arrive from other instances; NSFL stays refused. */
  'remote_nsfw.accepted': { schema: type('boolean'), default: false },
  /** The instance's brand pack: its colours, mark, wordmark and icons. None renders the site as before. */
  'site.brand': { schema: SiteBrand, default: '' as const },
  /** The site banner (banner.ts); off until an admin publishes one. */
  'site.banner': { schema: SiteBanner, default: defaultBanner },
  /** Which communities' posts Home lists, its Atom feed and the API's `all` feed included. */
  'home.shows': { schema: HomeShows, default: 'everything' as const },
  /** The token-authenticated JSON API (/api/v1): off until an admin turns it on, so deploying it exposes nothing. */
  'api.enabled': { schema: type('boolean'), default: false },
};

/** One key: the schema a stored value must pass, and the value when no row exists. */
export type SiteSetting<T> = { schema: Type<T>; default: T };
export type SiteSettingKey = keyof typeof definitions;
export type SiteSettingValue<K extends SiteSettingKey> = (typeof definitions)[K]['schema']['infer'];
// A mapped type, so siteSettings[key] is SiteSetting<SiteSettingValue<K>> for a generic key too.
export const siteSettings: { [K in SiteSettingKey]: SiteSetting<SiteSettingValue<K>> } = definitions;

export const killSwitches = [
  'registration.enabled',
  'remote_media.enabled',
  'inbox.enabled',
  'uploads.enabled',
  'posting.enabled',
  'delivery.enabled',
  'api.enabled',
] as const satisfies readonly SiteSettingKey[];
