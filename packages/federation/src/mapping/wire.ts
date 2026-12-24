import { storable, withoutNul } from '@feddit-core/core/storable';
import { type } from 'arktype';

// ArkType schemas for the wire objects peers send, covering the fields the mapping reads.
// Undeclared keys pass through untouched (ArkType ignores them); the stored `raw` keeps them.

/**
 * Plain HTTP in local development only, under the rule the instance origin follows
 * (core/config.ts): FEDDIT_CORE_ALLOW_HTTP_ORIGIN=1 and a localhost or *.test host. Read per call,
 * so tests can set it.
 */
const devHttp = (url: URL) =>
  url.protocol === 'http:' &&
  process.env.FEDDIT_CORE_ALLOW_HTTP_ORIGIN === '1' &&
  (url.hostname === 'localhost' || url.hostname.endsWith('.test'));

/**
 * An ActivityPub IRI (ids, inboxes, collections, keys, references, audience): https only, http
 * only under devHttp, and never with a NUL, which no stored id can hold.
 */
export const Iri = type('string.url').narrow((value, ctx) => {
  const url = new URL(value);
  return ((url.protocol === 'https:' || devHttp(url)) && !value.includes('\u0000')) || ctx.mustBe('an https URL');
});
/** A reference: the IRI itself, or an embedded object that carries it. */
export const Ref = Iri.or({ id: Iri });
/**
 * `to` or `cc`: one value or an array (Lemmy sends arrays, Fedify collapses one-element arrays).
 * Any string is read: a peer's Block came with an http address in `cc`. communityOf() skips what is
 * not an Iri and the visibility rule matches the names of Public only, so such an address is never
 * fetched, taken for a community or for Public; it only stays in the document, which is relayed as received.
 * So is a number (NodeBB puts the number of an account of its own there) or a null. An embedded object is refused: it may name a community.
 */
const Address = type('string | number | null');
const Addresses = Address.or(Address.array());
export const Timestamp = type('string.date.iso');

// Optional display fields. Many servers write null for a value they do not have (Lemmy: the
// mediaType of a link whose type it could not tell); it reads as if the field were absent.
const NullableText = type('string | null');
const NullableFlag = type('boolean | null');
const NullableTime = Timestamp.or('null');
/** NSFW and NSFL marks: null is refused, as reading it as absent would clear a mark held here. */
const Mark = type('boolean');

const web = (url: URL) => url.protocol === 'https:' || url.protocol === 'http:';
/** A link or picture address as sent, kept only when it is http(s): a bad one drops the link or picture, not the post or profile. */
export const webUrl = (value: string | null | undefined): string | null =>
  typeof value === 'string' && URL.canParse(value) && web(new URL(value)) ? value : null;

/** The Markdown an object was written in. */
const MarkdownSource = type({ content: 'string', mediaType: "'text/markdown'" });
/**
 * The Markdown in a `source`, or null when it holds none we can read: some servers send a bare
 * string, a null mediaType or another format. The HTML beside it is used then.
 */
export const markdownOf = (source: unknown): string | null => (MarkdownSource.allows(source) ? withoutNul(source.content) : null);
/** Lemmy and PieFed: `{ identifier: 'en', name: 'English' }`. */
export const Language = type({ identifier: 'string', 'name?': NullableText });
/** One size of an actor's icon or banner (actorFromWire): its address is filtered by webUrl(). */
export const Picture = type({ url: 'string', 'width?': 'unknown', 'height?': 'unknown' });
/** An attachment of a Page or Note: any string, filtered by webUrl(). */
export const Attachment = type({
  type: 'string',
  'href?': NullableText,
  'url?': NullableText,
  'name?': NullableText,
  'mediaType?': NullableText,
});
const Preview = type({ 'type?': 'string', url: NullableText, 'name?': NullableText });

const addressing = {
  'to?': Addresses,
  'cc?': Addresses,
  /** Decides which community an object belongs to, so an address that is not an Iri is refused, not skipped. */
  'audience?': Iri.or('null'),
} as const;

export const WireActor = type({
  type: "'Person' | 'Group' | 'Application' | 'Service'",
  id: Iri,
  /** The account name in a handle: one with a NUL cannot be stored, so the actor is not read. */
  preferredUsername: storable,
  'name?': NullableText,
  'summary?': NullableText,
  'source?': 'unknown',
  inbox: Iri,
  'outbox?': Iri.or('null'),
  'followers?': Iri.or('null'),
  /** Bridgy Fed embeds the collection. */
  'featured?': Iri.or('object').or('null'),
  /** Lemmy names a Group's moderators collection here; PeerTube lists the owner's account. */
  'attributedTo?': 'unknown',
  /** PieFed and Mbin name it here (PieFed sends both). */
  'moderators?': Iri.or('null'),
  'endpoints?': type({ 'sharedInbox?': Iri }).or('null'),
  'publicKey?': { id: Iri, owner: Iri, publicKeyPem: 'string' },
  /** One Picture or a list of sizes (PeerTube); one that cannot be read is no picture. */
  'icon?': 'unknown',
  'image?': 'unknown',
  'sensitive?': Mark,
  /** PieFed: not safe for life. */
  'nsfl?': Mark,
  /** Search consent (Mastodon, PieFed): directory listing and search indexing. Null is no consent. */
  'discoverable?': NullableFlag,
  'indexable?': NullableFlag,
  'postingRestrictedToMods?': 'boolean',
  /** PieFed: shown to anyone posting in the community. */
  'postingWarning?': NullableText,
  /** A Group's languages (Lemmy, PieFed). */
  'language?': Language.or(Language.array()).or('null'),
  'published?': NullableTime,
  'updated?': NullableTime,
});
export type WireActor = typeof WireActor.infer;

const content = {
  id: Iri,
  /** Lemmy: the author's IRI. PeerTube-style peers send an array of Person and Group objects. */
  attributedTo: Ref.or(Ref.array()),
  'content?': NullableText,
  'mediaType?': NullableText,
  'source?': 'unknown',
  'language?': Language.or('null'),
  /** Mbin sends null as the text of a post that has none. */
  'contentMap?': 'Record<string, string | null> | null',
  'published?': NullableTime,
  'updated?': NullableTime,
  ...addressing,
} as const;

/** A post. Lemmy also reads Article and Video as posts; PieFed polls are Question (not mapped yet). */
export const WirePage = type({
  ...content,
  type: "'Page' | 'Article' | 'Video'",
  name: 'string',
  'attachment?': Attachment.array().or('null'),
  'image?': Preview.or('null'),
  'sensitive?': Mark,
  'nsfl?': Mark,
  'commentsEnabled?': NullableFlag,
  'stickied?': NullableFlag,
});
export type WirePage = typeof WirePage.infer;

/** A comment: a Note that replies to a post or to another comment. */
export const WireNote = type({
  ...content,
  type: "'Note'",
  inReplyTo: Iri,
  'distinguished?': NullableFlag,
  // Read leniently (commentFromNote): neither may refuse a comment.
  'attachment?': 'unknown',
  'sensitive?': 'unknown',
});
export type WireNote = typeof WireNote.infer;

/** A community's moderators collection (Lemmy, PieFed). */
export const WireModerators = type({
  type: "'OrderedCollection'",
  id: Iri,
  orderedItems: Iri.array(),
  'totalItems?': 'number',
});

/** Every activity type the mapping reads; the object is checked per type. */
export const WireActivity = type({
  type: 'string',
  id: Iri,
  actor: Ref,
  'object?': 'unknown',
  'target?': Ref.or('null'),
  'summary?': NullableText,
  'content?': NullableText,
  /** Lemmy's ban flag: also remove the banned user's content. */
  'removeData?': NullableFlag,
  /** Ban expiry: Lemmy sends `expires`, PieFed sends `expires` and `endTime`. */
  'expires?': NullableTime,
  'endTime?': NullableTime,
  ...addressing,
});
export type WireActivity = typeof WireActivity.infer;

/** The IRI of a reference. */
export const refId = (ref: typeof Ref.infer): string => (typeof ref === 'string' ? ref : ref.id);

/** One-or-many as an array. */
export const many = <T>(value: T | T[] | null | undefined): T[] => (value == null ? [] : Array.isArray(value) ? value : [value]);
