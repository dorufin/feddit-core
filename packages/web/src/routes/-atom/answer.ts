import { createHash } from 'node:crypto';
import { publicOrigin } from '@feddit-core/core/config';
import { readSyndication, type Syndication, type SyndicationSubject } from '@feddit-core/core/feeds/syndication';
import type { PostPage } from '@feddit-core/core/posts/read';
import { readSetting } from '@feddit-core/core/settings/read';
import type { ActorRef } from '@feddit-core/schema/views';
import { DEFAULT_LOCALE } from '../../i18n/negotiate.ts';
import { createMarkdownRenderer, type MarkdownRenderer } from '../../server/markdown.ts';
import { atomPath, communityPath, feedPaths, userPath } from '../../shell/paths.ts';
import { pageTitle } from '../../shell/title.ts';
import { postMedia } from '../post/-page-data.ts';
import { profileTitle } from '../u/$handle/-head.ts';
import { absoluteHtml, atomXml, htmlText, type AtomEntry } from './atom.ts';

// The answer of a feed's address (/feed.atom, /local/feed.atom, /c/<name>/feed.atom, /u/<name>/feed.atom):
// the Atom document of core's readSyndication, the same for everyone. No session is read and nothing in
// the answer depends on the request but its validator, so it may be cached anywhere for five minutes. The
// titles are in the site's default language, as the request's own is not asked.

const atomType = 'application/atom+xml; charset=utf-8';
const cacheControl = 'public, max-age=300';

/** The page a feed lists, as a path here. */
const pagePath = (subject: SyndicationSubject, actor: ActorRef | null): string =>
  subject.kind === 'home'
    ? feedPaths.home
    : subject.kind === 'local'
      ? feedPaths.local
      : subject.kind === 'community'
        ? communityPath(actor!)
        : userPath(actor!);

/** The feed's title: the page's own, as its tab names it, in the site's default language. */
export function feedTitle(subject: SyndicationSubject['kind'], site: string, actor: ActorRef | null): string {
  if (subject === 'home') return pageTitle(DEFAULT_LOCALE, site, 'feed.home');
  if (subject === 'local') return pageTitle(DEFAULT_LOCALE, site, 'feed.local');
  if (!actor) return site;
  return subject === 'community' ? `${actor.displayName ?? actor.name} · ${site}` : profileTitle(DEFAULT_LOCALE, site, actor);
}

/** The post's body as its page renders it, and its link: the picture itself (through the proxy rule) for an image post. */
function entryHtml({ view, body }: PostPage, renderer: MarkdownRenderer): string {
  const content = { kind: 'post', id: view.id, apId: view.apId } as const;
  const text =
    body?.kind === 'markdown'
      ? renderer.render(body.source, { idPrefix: view.id, content }).html
      : body
        ? renderer.sanitize(body.html, { baseUrl: body.baseUrl, content }).html
        : '';
  const { image } = postMedia(view, renderer);
  const link = image
    ? `<p><img src="${htmlText(image)}" alt=""></p>`
    : view.url && /^https?:\/\//i.test(view.url)
      ? `<p><a href="${htmlText(view.url)}">${htmlText(view.url)}</a></p>`
      : '';
  return absoluteHtml(link + text, view.permalink!);
}

function entryOf(page: PostPage, origin: string, renderer: MarkdownRenderer): AtomEntry {
  const { view } = page;
  return {
    id: view.apId,
    title: view.title,
    link: view.permalink!,
    published: view.publishedAt,
    updated: view.editedAt ?? view.publishedAt,
    author: { name: view.author.displayName || `@${view.author.handle}`, uri: `${origin}${userPath(view.author)}` },
    category: { term: view.community.handle, label: view.community.displayName ?? view.community.name },
    html: entryHtml(page, renderer),
  };
}

/** The document for a found feed. Exported for the unit test, which renders a read without a server. */
export async function feedDocument(subject: SyndicationSubject, found: Syndication, origin: string): Promise<string> {
  const site = (await readSetting('site.name')) || (URL.parse(origin)?.host ?? '');
  const renderer = await createMarkdownRenderer();
  const page = `${origin}${pagePath(subject, found.actor)}`;
  return atomXml({
    id: page,
    title: feedTitle(subject.kind, site, found.actor),
    self: `${origin}${atomPath(pagePath(subject, found.actor))}`,
    page,
    entries: found.posts.map((post) => entryOf(post, origin, renderer)),
  });
}

/** Whether an If-None-Match header names `etag`, compared weakly (RFC 9110 13.1.2), or is `*`. */
export const matches = (header: string | null, etag: string): boolean =>
  header !== null &&
  header.split(',').some((tag) => {
    const candidate = tag.trim();
    return candidate === '*' || candidate.replace(/^W\//, '') === etag.replace(/^W\//, '');
  });

/** The answer of a feed's address: the document, a 304 for a request that already holds it, or a plain 404. */
export async function answerFeed(request: Request, subject: SyndicationSubject): Promise<Response> {
  const origin = publicOrigin();
  if (!origin) throw new Error('PUBLIC_ORIGIN is not set; a feed needs absolute addresses');
  const found = await readSyndication(subject);
  if (!found) return new Response('not found\n', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const xml = await feedDocument(subject, found, origin);
  const etag = `W/"${createHash('sha256').update(xml).digest('base64url').slice(0, 32)}"`;
  // Never indexed: the pages it lists are, where their community or person allows it (their own noindex).
  const headers = { 'cache-control': cacheControl, etag, 'x-robots-tag': 'noindex' };
  if (matches(request.headers.get('if-none-match'), etag)) return new Response(null, { status: 304, headers });
  return new Response(request.method === 'HEAD' ? null : xml, { headers: { ...headers, 'content-type': atomType } });
}
