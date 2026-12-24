import { isImageContentType } from '@feddit-core/core/media/image-src';
import { postTitleMaxLength } from '@feddit-core/core/posts/input';
import type { PostBody, PostPage } from '@feddit-core/core/posts/read';
import { markdownMaxLength } from '@feddit-core/schema/markdown';
import { actorName, handleHost, neutraliseBidi } from '@feddit-core/ui/components/names.ts';
import type { Kept } from './-types.ts';

// What Create post opens with for a cross-post (/submit?crosspost=<post id>): the title, the link and, under a line that says
// where it is from, the text as a quote. It is an ordinary post from here on: everything in it can be changed.

/** A name that stands in a Markdown link's text as it is. */
const inLink = (name: string) =>
  neutraliseBidi(name)
    .replace(/\s+/g, ' ')
    .replace(/[\\`*_[\]<>~^]/g, '\\$&');

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };

/** The words of a post that came as HTML alone (already sanitised), a blank line between its blocks. Only ever shown as text. */
const wordsOf = (html: string) =>
  html
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|pre|ul|ol|tr|table)>/g, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#39|\w+);/g, (whole, name: string) => entities[name] ?? whole)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const quoted = (text: string) =>
  text
    // Every line break Markdown knows, or what follows a lone carriage return would stand outside the quote.
    .split(/\r\n?|\n/)
    .map((line) => (line === '' ? '>' : `> ${line}`))
    .join('\n');

/** `body` is core's, its HTML already sanitised. */
export function crossPosted(
  { view, altText }: Pick<PostPage, 'view' | 'altText'>,
  body: PostBody | null,
  /** "Cross-posted from {source}", in the site's language: it is part of the post. */
  from: (source: string) => string,
): Kept {
  const { community } = view;
  const place = community.local ? actorName(community) : `${actorName(community)} (${handleHost(community.handle)})`;
  // The discussion where everyone can open it: here for a post made here, else on its own server.
  const at = view.author.local && view.permalink ? view.permalink : view.apId;
  const source = from(`[${inLink(place)}](${at.replace(/[()\s<>]/g, (char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`)})`);
  const words = body === null ? '' : body.kind === 'markdown' ? body.source.trim() : wordsOf(body.html);
  const text = words === '' ? source : `${source}\n\n${quoted(words)}`;
  return {
    community: null,
    type: view.url === null ? 'text' : 'link',
    title: [...view.title].slice(0, postTitleMaxLength).join(''),
    url: view.url ?? '',
    body: text.slice(0, markdownMaxLength),
    // A picture keeps what its author says it shows.
    alt: isImageContentType(view.urlContentType) ? (altText ?? '') : '',
    nsfw: view.sensitive || view.nsfl,
  };
}
