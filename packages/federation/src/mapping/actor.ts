import { withoutNul } from '@feddit-core/core/storable';
import { compact, jsonWithoutNul, parse, textWithoutNul, type JsonObject } from './json.ts';
import { languageToWire } from './language.ts';
import type { ActorRecord, ModeratorsRecord } from './records.ts';
import { Iri, many, markdownOf, Picture, Ref, refId, webUrl, WireActor, WireModerators } from './wire.ts';

const date = (value: string | null | undefined) => (value == null ? null : new Date(value));
const consent = (value: boolean | null | undefined) => (value === undefined ? true : value === true);
const pixels = (value: unknown) => (typeof value === 'number' ? value : 0);
/**
 * The address of an icon or banner: one object, or the largest of a list of sizes (PeerTube), the
 * first when none says its size. One that is not an http(s) address, or holds a NUL, is no picture:
 * the actor arrives without it.
 */
function picture(sent: unknown): string | null {
  const sizes = many(sent).flatMap((one) => {
    if (!Picture.allows(one) || webUrl(one.url) === null || one.url.includes('\u0000')) return [];
    return [{ url: one.url, size: Math.max(pixels(one.width), pixels(one.height)) }];
  });
  return sizes.sort((a, b) => b.size - a.size)[0]?.url ?? null;
}

/**
 * Person, Group, Application or Service document to an actors row (Group is a community).
 * Absent search consent reads as the columns' default, true: Lemmy never sends it. (Mastodon
 * reads an absent flag as an opt-out, which is why the outbound mapping always sends both.) A null
 * one gives no consent, so it reads as false.
 */
export function actorFromWire(json: unknown): ActorRecord {
  const actor = parse(WireActor, json, 'actor');
  const group = actor.type === 'Group';
  return {
    apId: actor.id,
    kind: actor.type,
    name: actor.preferredUsername,
    displayName: textWithoutNul(actor.name),
    summaryHtml: textWithoutNul(actor.summary),
    summaryMd: markdownOf(actor.source),
    inboxUrl: actor.inbox,
    sharedInboxUrl: actor.endpoints?.sharedInbox ?? null,
    outboxUrl: actor.outbox ?? null,
    followersUrl: actor.followers ?? null,
    featuredUrl: Ref.allows(actor.featured) ? refId(actor.featured) : null,
    // Not unwrapped from a list: PeerTube's holds the owner's account, which is no collection.
    moderatorsUrl: group ? ((Iri.allows(actor.attributedTo) ? actor.attributedTo : actor.moderators) ?? null) : null,
    iconUrl: picture(actor.icon),
    bannerUrl: picture(actor.image),
    sensitive: actor.sensitive ?? false,
    nsfl: group && (actor.nsfl ?? false),
    discoverable: consent(actor.discoverable),
    indexable: consent(actor.indexable),
    bot: actor.type === 'Service',
    postingRestrictedToMods: actor.postingRestrictedToMods ?? false,
    postingWarning: group ? textWithoutNul(actor.postingWarning) : null,
    // A code with a NUL is no language code: it is left out.
    languages: group ? many(actor.language).flatMap(({ identifier }) => (identifier.includes('\u0000') ? [] : [identifier])) : [],
    publishedAt: date(actor.published),
    updatedAt: date(actor.updated),
    publicKey: actor.publicKey
      ? { keyId: actor.publicKey.id, ownerApId: actor.publicKey.owner, pem: withoutNul(actor.publicKey.publicKeyPem) }
      : null,
    raw: jsonWithoutNul(json),
  };
}

/**
 * An actors row to its document, in Lemmy's shape: a Group names its moderators collection in
 * `attributedTo`, carries `sensitive`, `postingRestrictedToMods` and `language`, and every
 * actor has `endpoints.sharedInbox` and its `publicKey`. PieFed's vocabulary is added: `nsfl`
 * and `postingWarning` on a Group, `discoverable` and `indexable` on every actor.
 */
export function actorToWire(actor: ActorRecord): JsonObject {
  const group = actor.kind === 'Group';
  const image = (url: string | null) => (url === null ? undefined : { type: 'Image', url });
  return compact({
    type: actor.kind,
    id: actor.apId,
    url: actor.pageUrl ?? undefined,
    preferredUsername: actor.name,
    inbox: actor.inboxUrl ?? undefined,
    outbox: actor.outboxUrl ?? undefined,
    followers: actor.followersUrl ?? undefined,
    publicKey: actor.publicKey
      ? { id: actor.publicKey.keyId, owner: actor.publicKey.ownerApId, publicKeyPem: actor.publicKey.pem }
      : undefined,
    name: actor.displayName ?? undefined,
    summary: actor.summaryHtml ?? undefined,
    source: actor.summaryMd === null ? undefined : { content: actor.summaryMd, mediaType: 'text/markdown' },
    icon: image(actor.iconUrl),
    image: image(actor.bannerUrl),
    sensitive: group ? actor.sensitive : undefined,
    nsfl: group ? actor.nsfl : undefined,
    attributedTo: group ? (actor.moderatorsUrl ?? undefined) : undefined,
    postingRestrictedToMods: group ? actor.postingRestrictedToMods : undefined,
    postingWarning: group ? (actor.postingWarning ?? undefined) : undefined,
    featured: actor.featuredUrl ?? undefined,
    endpoints: actor.sharedInboxUrl === null ? undefined : { sharedInbox: actor.sharedInboxUrl },
    language: group ? actor.languages.map(languageToWire) : undefined,
    discoverable: actor.discoverable,
    indexable: actor.indexable,
    published: actor.publishedAt?.toISOString(),
    updated: actor.updatedAt?.toISOString(),
  });
}

export function moderatorsFromWire(json: unknown): ModeratorsRecord {
  const collection = parse(WireModerators, json, 'moderators');
  return { apId: collection.id, moderatorApIds: collection.orderedItems };
}

/** Lemmy's shape: no totalItems. */
export function moderatorsToWire(moderators: ModeratorsRecord): JsonObject {
  return { type: 'OrderedCollection', id: moderators.apId, orderedItems: moderators.moderatorApIds };
}
