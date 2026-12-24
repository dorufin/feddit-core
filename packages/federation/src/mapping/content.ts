import { withoutNul } from '@feddit-core/core/storable';
import { compact, jsonWithoutNul, MappingError, parse, textWithoutNul, type JsonObject } from './json.ts';
import { languageFromWire, languageToWire } from './language.ts';
import type { CommentRecord, PostRecord } from './records.ts';
import { isPublic, PUBLIC } from './vocabulary.ts';
import { Attachment, Iri, many, markdownOf, refId, webUrl, WireNote, WirePage } from './wire.ts';

const date = (value: string | null | undefined) => (value == null ? null : new Date(value));

/** The author: Lemmy sends one IRI; PeerTube-style peers send Person and Group objects, the Person first. */
function author(attributedTo: WirePage['attributedTo']): string {
  const refs = many(attributedTo);
  const person = refs.find((ref) => typeof ref !== 'string' && 'type' in ref && ref.type === 'Person') ?? refs[0];
  if (person === undefined) throw new MappingError('attributedTo is empty');
  return refId(person);
}

type Addressed = Pick<WirePage, 'audience' | 'to' | 'cc'>;

/**
 * The addresses in `to` and `cc` that may name a community: not Public, a followers collection or
 * the author. One that is not text stays, as no community (postFromPage).
 */
const candidates = (object: Addressed, authorApId: string) =>
  [...many(object.to), ...many(object.cc)].filter(
    (address) => typeof address !== 'string' || (!isPublic(address) && address !== authorApId && !address.endsWith('/followers')),
  );

/**
 * The community a post or comment belongs to: `audience` (Lemmy, PieFed, Mbin), else the first
 * candidate in `to` and `cc`. An address that is not an https IRI is skipped.
 */
export function communityOf(object: Addressed, authorApId: string): string | null {
  return object.audience ?? candidates(object, authorApId).find((address): address is string => Iri.allows(address)) ?? null;
}

/** The content type of a picture that names none: some image, so the post stays an image post. */
export const IMAGE_TYPE = 'image/*';

/** Links, pictures and files (Document from most servers; Audio and Video from GoToSocial). */
const attachmentTypes = new Set(['Link', 'Image', 'Document', 'Audio', 'Video']);
const pictureName = /\.(jpe?g|png|gif|webp|avif)$/i;

/**
 * The attachments of a post or comment that can be used, in order: at an http(s) address (not
 * javascript:, data: or file:) and not a Link to the object itself, which PieFed adds to a
 * gallery. An Image is a picture, and so is a Document of an image type (Mastodon, Misskey,
 * Pixelfed), or of none when its address ends like a picture's (a PieFed gallery).
 */
function attachmentsOf(objectId: string, attachments: unknown) {
  return many(attachments).flatMap((sent) => {
    if (!Attachment.allows(sent) || !attachmentTypes.has(sent.type)) return [];
    const url = webUrl(sent.href ?? sent.url);
    if (url === null || (sent.type === 'Link' && url === objectId)) return [];
    const mediaType = sent.mediaType || null;
    const picture =
      sent.type === 'Image' || (sent.type === 'Document' && (mediaType?.startsWith('image/') ?? pictureName.test(new URL(url).pathname)));
    return [{ url, picture, mediaType, name: textWithoutNul(sent.name) }];
  });
}

/**
 * Page (or Article, Video) to a posts row. The link of the post is its first attachment that can
 * be used; without one the post still arrives. A picture makes an image post, with its alt text
 * in `name`; the preview image is the Page's `image`.
 */
export function postFromPage(json: unknown): PostRecord {
  const page = parse(WirePage, json, 'Page');
  const authorApId = author(page.attributedTo);
  const communityApId = communityOf(page, authorApId);
  if (communityApId === null) throw new MappingError(`Page ${page.id} names no community`);
  // A post is stored in the community its addresses name first, so one skipped ahead of it would move the post.
  if (!page.audience && candidates(page, authorApId)[0] !== communityApId) {
    throw new MappingError(`Page ${page.id}: the first community it names must be an https URL`);
  }
  const [attached] = attachmentsOf(page.id, page.attachment);
  return {
    apId: page.id,
    authorApId,
    communityApId,
    title: withoutNul(page.name),
    url: attached?.url ?? null,
    urlContentType: attached?.mediaType ?? (attached?.picture ? IMAGE_TYPE : null),
    altText: attached?.picture ? attached.name : null,
    thumbnailUrl: webUrl(page.image?.url),
    bodyMd: markdownOf(page.source),
    contentHtml: textWithoutNul(page.content),
    language: languageFromWire(page.language, page.contentMap),
    sensitive: page.sensitive ?? false,
    nsfl: page.nsfl ?? false,
    locked: page.commentsEnabled == null ? null : !page.commentsEnabled,
    featuredCommunity: page.stickied ?? null,
    publishedAt: date(page.published),
    editedAt: date(page.updated),
    raw: jsonWithoutNul(json),
  };
}

/** Lemmy's attachment: an Image with its media type and alt text when the post links an image, else a Link. */
function attachmentToWire(url: string, post: PostRecord): JsonObject {
  const mediaType = post.urlContentType === IMAGE_TYPE ? undefined : (post.urlContentType ?? undefined);
  if (post.urlContentType?.startsWith('image/')) return compact({ type: 'Image', url, mediaType, name: post.altText ?? undefined });
  return compact({ href: url, type: 'Link', mediaType });
}

/** A posts row to its Page, with the Lemmy vocabulary feddit-core always sends (README.md), plus PieFed's nsfl. */
export function postToPage(post: PostRecord): JsonObject {
  return compact({
    type: 'Page',
    id: post.apId,
    url: post.pageUrl ?? undefined,
    attributedTo: post.authorApId,
    to: [post.communityApId, PUBLIC],
    name: post.title,
    cc: [],
    content: post.contentHtml ?? undefined,
    mediaType: 'text/html',
    source: post.bodyMd === null ? undefined : { content: post.bodyMd, mediaType: 'text/markdown' },
    attachment: post.url === null ? [] : [attachmentToWire(post.url, post)],
    image: post.thumbnailUrl === null ? undefined : { type: 'Image', url: post.thumbnailUrl },
    sensitive: post.sensitive,
    nsfl: post.nsfl,
    commentsEnabled: !(post.locked ?? false),
    stickied: post.featuredCommunity ?? false,
    language: post.language === null ? undefined : languageToWire(post.language),
    published: post.publishedAt?.toISOString(),
    updated: post.editedAt?.toISOString(),
    audience: post.communityApId,
  });
}

/** Most attachments read of a comment, links to other files included. */
const commentAttachmentsMax = 10;

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** One line of text that Markdown reads as written: no markup, no emoji, no `::` sizing (core's markdown/images.ts). */
const escapeMarkdown = (text: string) => text.replace(/\s+/g, ' ').replace(/[\\`*_[\]<>&:~^]/g, '\\$&');
/** Whether `text` holds `address` itself, not only a longer one that starts with it. */
const holds = (text: string, address: string) =>
  text
    .split(address)
    .slice(1)
    .some((rest) => !/^[\w/-]/.test(rest));

/**
 * A comment's body with its attachments at the end, as Lemmy adds them, since a comment has no
 * other place for one: in the Markdown when there is any, else in the HTML. Core renders or
 * sanitises the body afterwards, so a picture loads under the rules of any picture in a comment.
 * On a Note marked sensitive a picture is a link: comments have no mark of their own to hide it by.
 */
function bodyOf(note: WireNote): Pick<CommentRecord, 'bodyMd' | 'contentHtml'> {
  const bodyMd = markdownOf(note.source);
  const contentHtml = textWithoutNul(note.content);
  const text = bodyMd || contentHtml || '';
  const sensitive = note.sensitive != null && note.sensitive !== false;
  const added = new Map(
    attachmentsOf(note.id, note.attachment)
      .slice(0, commentAttachmentsMax)
      .filter(({ url }) => !holds(text, url) && !holds(text, escapeHtml(url)))
      .map(({ url, picture, name }) => [new URL(url).href, { shown: picture && !sensitive, name: name?.trim() }]),
  );
  if (added.size === 0) return { bodyMd, contentHtml };
  const attached = [...added];
  if (bodyMd) {
    const lines = attached.map(([href, { shown, name }]) => {
      const address = href.replace(/[\\()]/g, '\\$&');
      return shown ? `![${escapeMarkdown(name ?? '')}](${address})` : `[${escapeMarkdown(name || href)}](${address})`;
    });
    return { bodyMd: [bodyMd, ...lines].join('\n\n'), contentHtml };
  }
  const lines = attached.map(([href, { shown, name }]) =>
    shown
      ? `<p><img src="${escapeHtml(href)}" alt="${escapeHtml(name ?? '')}"></p>`
      : `<p><a href="${escapeHtml(href)}">${escapeHtml(name || href)}</a></p>`,
  );
  return { bodyMd, contentHtml: text + lines.join('') };
}

/** Note to a comments row. A Note that replies to nothing (a microblog post) is not a comment. */
export function commentFromNote(json: unknown): CommentRecord {
  const note = parse(WireNote, json, 'Note');
  const authorApId = author(note.attributedTo);
  return {
    apId: note.id,
    authorApId,
    inReplyToApId: note.inReplyTo,
    communityApId: communityOf(note, authorApId),
    ...bodyOf(note),
    language: languageFromWire(note.language, note.contentMap),
    distinguished: note.distinguished ?? false,
    publishedAt: date(note.published),
    editedAt: date(note.updated),
    raw: jsonWithoutNul(json),
  };
}

export function commentToNote(comment: CommentRecord): JsonObject {
  return compact({
    type: 'Note',
    id: comment.apId,
    url: comment.pageUrl ?? undefined,
    attributedTo: comment.authorApId,
    to: [PUBLIC],
    cc: comment.communityApId === null ? [] : [comment.communityApId],
    content: comment.contentHtml ?? undefined,
    inReplyTo: comment.inReplyToApId,
    mediaType: 'text/html',
    source: comment.bodyMd === null ? undefined : { content: comment.bodyMd, mediaType: 'text/markdown' },
    language: comment.language === null ? undefined : languageToWire(comment.language),
    published: comment.publishedAt?.toISOString(),
    updated: comment.editedAt?.toISOString(),
    distinguished: comment.distinguished,
    audience: comment.communityApId ?? undefined,
    attachment: [],
  });
}
