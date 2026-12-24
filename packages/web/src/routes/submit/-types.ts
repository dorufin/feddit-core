import type { MessageKey } from '../../i18n/translate.ts';
import type { AlreadyThere } from '../-cross-posts/discussions.ts';
import type { CommunityDetails } from '../c/-details.ts';

// The composer's data and its error codes, shared by the server (the loader, the form handler)
// and the browser. Plain data only: nothing here imports server code.

export const postTypes = ['text', 'link', 'image'] as const;
export type PostType = (typeof postTypes)[number];

/** Why a community does not take the person's post: it is open to its moderators alone, or it banned them. */
export type Closed = 'mods' | 'banned';

/** A community the picker lists. Remote ones are those the person follows, and one the form was asked to start in. */
export interface PickerCommunity {
  id: string;
  /** `name` for a local community, `name@host` for a remote one. */
  handle: string;
  /** Its display name, or its short name without one. */
  name: string;
  /** What its avatar shows without a picture, made on the server (avatar-initial.ts). */
  initial: string;
  /** Null where this instance does not know (a remote community). */
  subscribers: number | null;
  /** Set for one that does not take this person's post: shown with the reason, not chosen. */
  closed: Closed | null;
}

/** What the chooser adds to a community once it opens (loadChooser): too much for every visit to the page. */
export interface ChooserLine {
  /** Where its picture loads from: this instance or the image proxy, never the remote address. */
  picture: string | null;
  /** Its description as one plain line. */
  about: string | null;
}

/** What the page beside the form shows about the chosen community. */
export interface CommunityPanel extends Pick<CommunityDetails, 'title' | 'initial' | 'stats'> {
  id: string;
  handle: string;
  picture: string | null;
  /** Its whole description, as HTML to print (c/-details.ts, aboutHtml). */
  about: string | null;
  /** Local communities only: what the moderators ask posters to read first. */
  warning: string | null;
  /** Every post in it is marked sensitive. */
  sensitive: boolean;
  closed: Closed | null;
}

/** What the page a link names says of itself, for its card while the post is written. */
export interface LinkCardData {
  title: string | null;
  /** Its picture through the image proxy, never the remote address. */
  picture: string | null;
}

/** The post being edited, as its author sees it. */
export interface EditTarget {
  id: string;
  community: string;
  title: string;
  /** Set for a link post and for a picture post, whose picture it is. */
  url: string | null;
  /** The link's picture, and the picture of a post uploaded here, whose address is not the author's to change. */
  thumbnail: string | null;
  image: string | null;
  bodyMd: string;
  sensitive: boolean;
}

/**
 * Everything typed into the form when the server refused it. Without JavaScript the refusal is a
 * redirect and the form is built again from this (-flash.ts keeps it for the viewer); the file of
 * an image post cannot come back.
 */
export interface Kept {
  /** A community id, or null when none was chosen. */
  community: string | null;
  type: PostType;
  title: string;
  url: string;
  body: string;
  alt: string;
  nsfw: boolean;
}

export type Unavailable = 'signed-out' | 'not-found' | 'not-author' | 'deleted' | 'removed' | 'gated';

export type ComposerData =
  | { status: 'unavailable'; reason: Unavailable }
  | {
      status: 'ready';
      /** The viewer's actor id: what browser-kept drafts are scoped to. */
      actorId: string;
      communities: PickerCommunity[];
      /** More communities exist than the picker lists (200): the person's own follows and the chosen one are kept first. */
      pickerTruncated: boolean;
      /** The community chosen to start with, or null. */
      selected: string | null;
      panel: CommunityPanel | null;
      /** uploads.enabled: a picture is offered only while it is on. */
      uploads: boolean;
      /** remote_media.enabled: while it is off a link's card is its address alone, so nothing is asked for it. */
      previews: boolean;
      edit: EditTarget | null;
      /**
       * What the form starts with in place of the saved post or nothing: what it had when it was refused without
       * JavaScript, or the post being cross-posted.
       */
      kept: Kept | null;
      /** `kept` is a post being cross-posted: nothing the person wrote, until they do. */
      crossPosted: boolean;
      /** Which communities have `kept`'s link already; null without one. */
      already: AlreadyThere | null;
    };

/** The codes the composer has a message for: field problems, refusals a post can meet, and the web's own. */
export const composerErrors = [
  'community.required',
  'title.required',
  'title.too_long',
  'url.required',
  'url.invalid',
  // The form without scripts can hold a link and a picture at once.
  'attachment.one',
  'body.too_long',
  'image.required',
  'alt.too_long',
  'auth.required',
  'auth.email_unverified',
  'auth.actor_deleted',
  'community.posting_restricted',
  'community.banned',
  'community.removed',
  'community.deleted',
  'target.not_found',
  'target.deleted',
  'target.removed',
  'post.author_required',
  // Posting is paused for the site (posting.enabled off): the policy's refusal of the post.
  'site.disabled',
  // The web's own: uploads are switched off (uploads.enabled), core's site.disabled for the upload.
  'upload.disabled',
  'rate.limited',
  // The post limit (core posts/limit.ts): its messages say in how many minutes the next post can be made.
  'post.too_soon',
  'post.hourly_limit',
  'media.unsupported_type',
  'media.invalid_image',
  'media.too_large',
  // Lane SAFE's scan of an upload: the image matched (the uploader is not told why), or no scanner answered.
  'media.rejected',
  'media.scan_unavailable',
  // The web's own: text the database cannot store (a NUL, core's storable), refused before anything is fetched or stored.
  'text.nul',
  'generic',
  'network',
] as const;

export type ComposerError = (typeof composerErrors)[number];

const known: ReadonlySet<string> = new Set(composerErrors);

/** A code from the URL or the server, as one the composer has a message for. */
export function asComposerError(code: string | undefined | null): ComposerError | undefined {
  if (!code) return undefined;
  return known.has(code) ? (code as ComposerError) : 'generic';
}

export type ErrorField = 'community' | 'title' | 'url' | 'body' | 'image' | 'alt';

/** The form control a code is about, so the message sits beside it. Null codes show over the writing. */
export function errorField(code: ComposerError): ErrorField | null {
  switch (code) {
    case 'community.required':
      return 'community';
    case 'title.required':
    case 'title.too_long':
      return 'title';
    case 'url.required':
    case 'url.invalid':
    case 'attachment.one':
      return 'url';
    case 'body.too_long':
      return 'body';
    case 'alt.too_long':
      return 'alt';
    case 'image.required':
    case 'media.unsupported_type':
    case 'media.invalid_image':
    case 'media.too_large':
    case 'media.rejected':
    case 'media.scan_unavailable':
    case 'upload.disabled':
      return 'image';
    default:
      return null;
  }
}

/** Where a code's message lives: media refusals have theirs in the media catalogue (lane B2). */
export function errorMessageKey(
  code: ComposerError,
): { area: 'media'; key: MessageKey<'media'> } | { area: 'composer'; key: MessageKey<'composer'> } {
  switch (code) {
    case 'media.unsupported_type':
    case 'media.invalid_image':
    case 'media.too_large':
    case 'media.rejected':
    case 'media.scan_unavailable':
      return { area: 'media', key: `error.${code}` };
    case 'upload.disabled':
      return { area: 'media', key: 'error.upload.disabled' };
    default:
      return { area: 'composer', key: `error.${code}` };
  }
}
