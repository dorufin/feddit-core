import { normalizeTitle, postTitleMaxLength } from '@feddit-core/core/posts/input';
import { markdownMaxLength } from '@feddit-core/schema/markdown';
import type { ComposerError, PostType } from './-types.ts';

// The checks a form can fail with a message beside a field. The browser runs them before it
// posts and the server again on what arrives (-submit.ts), so both answer with the same code.
// Pure and browser-safe. `NewPost` and `PostEdit` (core) remain the judge of what is written.

const linkMaxLength = 2000;
/** As core's post input allows (`AltText`). */
export const altTextMaxLength = 1000;

/** An http or https address without credentials, as core's post input accepts. */
export function httpUrl(value: string): boolean {
  const url = URL.parse(value);
  return (
    url !== null &&
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    !url.username &&
    !url.password &&
    value.length <= linkMaxLength
  );
}

/** Whether the address is a picture stored here (core media/upload.ts), not one elsewhere or one shown through the proxy. */
export function isUploaded(value: string, origin: string): boolean {
  const url = URL.parse(value);
  return url?.origin === origin && url.pathname.startsWith('/media/') && !url.pathname.startsWith('/media/proxy/');
}

export interface FieldValues {
  /** A new post, not an edit. */
  creating: boolean;
  community: string | null;
  type: PostType;
  title: string;
  url: string;
  body: string;
  /** A picture's description, uploaded or cross-posted; an edit has none. */
  alt?: string;
  hasImage: boolean;
}

/** Everything wrong with the fields, in the order the form shows them. */
export function problemsOf(values: FieldValues): ComposerError[] {
  const { creating, type } = values;
  const title = normalizeTitle(values.title);
  const url = values.url.trim();
  const found: (ComposerError | false)[] = [
    creating && values.community === null && 'community.required',
    // A new link post may leave the title empty: the linked page's title fills it in.
    title === '' && !(type === 'link' && creating) && 'title.required',
    [...title].length > postTitleMaxLength && 'title.too_long',
    type === 'link' && (url === '' ? 'url.required' : !httpUrl(url) && 'url.invalid'),
    type === 'image' && creating && !values.hasImage && 'image.required',
    type !== 'text' && creating && (values.alt ?? '').length > altTextMaxLength && 'alt.too_long',
    values.body.length > markdownMaxLength && 'body.too_long',
  ];
  return found.filter((code) => code !== false);
}

/** The first of them, or null: what the server answers with. */
export const firstProblem = (values: FieldValues): ComposerError | null => problemsOf(values)[0] ?? null;

/** `text` when it is one whole web address and nothing else, trimmed: what pasting turns into a card. */
export function wholeAddress(text: string): string | null {
  const url = text.trim();
  return !/\s/.test(url) && httpUrl(url) ? url : null;
}

/** An address without its scheme, as the card and the drafts show it. */
export const bareAddress = (url: string) => url.replace(/^https?:\/\//i, '');

/** The host a card names, as the post page does. */
export const domainOf = (url: string) => URL.parse(url)?.hostname.replace(/^www\./, '') ?? null;
