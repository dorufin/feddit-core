import { parseSort } from '@feddit-core/core/comments/sort';
import { showNsfw } from '@feddit-core/core/communities/gate';
import { threadFacts } from '@feddit-core/core/posts/facts';
import { readPost, type Viewer } from '@feddit-core/core/posts/read';
import { Uuid } from '@feddit-core/schema/ids';
import type { PostView } from '@feddit-core/schema/views';
import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { negotiateLocale } from '../../i18n/negotiate.ts';
import { pageSession } from '../../server/auth.ts';
import { createMarkdownRenderer } from '../../server/markdown.ts';
import { postPath } from '../../shell/paths.ts';
import { discussionsOf } from '../-cross-posts/discussions.ts';
import { gateData, requestNsfw } from '../c/-gate.ts';
import { removedData } from '../c/-removed.ts';
import { loadThread } from './$id/comments/-thread.ts';
import { postCommunity } from './-community.ts';
import { actorAvatar, authorAvatar, hasSpoiler, postMedia, threadVisible } from './-page-data.ts';
import { postForViewer } from './-withheld.ts';
import { input } from '../../server/input.ts';

/**
 * The post page's data, for the route loader (a server function: it runs on the server for a
 * document request and over fetch for a client-side navigation). Lane D adds its one loader
 * call for the thread here, beside readPost. Everything that depends on who looks (the gate,
 * a tombstone, a removed post) is decided in core's readPost; this renders what it hands over,
 * and leaves out who wrote a removed or deleted post for anyone it does not tell (-withheld.ts).
 */
export const loadPost = createServerFn({ method: 'GET' })
  .validator(input(type({ id: 'string', 'sort?': 'string', 'after?': 'string', 'also?': 'boolean' })))
  .handler(async ({ data }) => {
    const session = await pageSession();
    const viewer: Viewer = session ? { actorId: session.view.actorId, siteRole: session.view.siteRole } : null;
    const page = await readPost(data.id, viewer, undefined, requestNsfw(), showNsfw);
    if (!page) return Uuid.allows(data.id) ? removedData({ postId: data.id }, session) : null;
    // A flagged post that is not shown to this viewer sends the gate and nothing about the post (not even its community's name);
    // only someone who followed it before it was gated gets its id back, for their Unfollow there.
    if (page.gate !== 'none')
      return {
        ...gateData({ subject: 'post', gate: page.gate, handle: page.view.community.handle, back: postPath(page.view.id) }),
        unfollow: session && page.view.watching ? page.view.id : null,
      };
    const renderer = await createMarkdownRenderer();
    const { body } = page;
    const contentHtml =
      body?.kind === 'markdown'
        ? renderer.render(body.source, { idPrefix: page.view.id, content: { kind: 'post', id: page.view.id, apId: page.view.apId } }).html
        : body
          ? renderer.sanitize(body.html, { baseUrl: body.baseUrl, content: { kind: 'post', id: page.view.id, apId: page.view.apId } }).html
          : null;
    const { view } = page;
    const { thumbnail, image } = postMedia(view, renderer);
    const locale = negotiateLocale(getRequestHeader('accept-language'));
    // The page draws `thumbnail` and the byline's avatars (through the proxy rule, the avatars with the avatar mark, as a
    // feed row's: index/-feed/items.ts); the picture's, the author's avatar's and the community icon's own addresses stay
    // out of the page data. A tombstone's author stays out too, picture and all, but for staff and the author
    // (-withheld.ts: postForViewer).
    const shown = postForViewer(page, session?.view.actorId ?? null);
    const { author, community } = shown;
    const post: PostView = { ...shown, thumbnailUrl: null, authorIconUrl: null, communityIconUrl: null, contentHtml };
    // Only the reads: what each says of the post is decided above, or in core.
    // The other discussions of the link come with the page only where it shows them: the list, without scripts, and the
    // busiest under a thread that is empty.
    const also = data.also === true;
    const [inCommunity, thread, facts, found] = await Promise.all([
      postCommunity(page, viewer, { renderer, locale }),
      // The thread in the sort and page the route asked for (its address), the same on a document request and a reload.
      loadThread({ page, session, renderer, sort: parseSort(data.sort), after: data.after ?? null }),
      view.deleted || (view.removed && !page.moderator) ? null : threadFacts(view.id, viewer),
      view.crossPosts && (also || view.counts.comments === 0) ? discussionsOf(view.id, viewer, renderer) : null,
    ]);
    if (!inCommunity) return null;
    return {
      kind: 'post' as const,
      post,
      moderator: page.moderator,
      /** False while a moderator removed the post: the thread must not be sent either (the gate sends no post at all). */
      threadVisible: threadVisible(page),
      thread,
      /** The signed-in person, or null: who may see the author's actions and the action slots. */
      viewerId: session?.view.actorId ?? null,
      /** A site admin with two-factor on, for the action slots. */
      viewerAdmin: session?.view.siteRole === 'admin',
      thumbnail,
      image,
      /** What the author says the picture shows. */
      imageAlt: (image && page.altText?.trim()) || null,
      /** The byline's avatars, the author's in the aside too: a picture's resolved address or null, and the initial shown without one. None for a withheld author. */
      avatars: {
        community: actorAvatar(community, view.communityIconUrl, renderer),
        author: authorAvatar(author, view.authorIconUrl, renderer),
      },
      domain: view.url ? (URL.parse(view.url)?.hostname.replace(/^www\./, '') ?? null) : null,
      /** The body holds a spoiler: the post's Spoiler badge, derived from the text it already has. */
      spoiler: hasSpoiler(contentHtml),
      /** Where else its link is discussed, the post itself among them; `open` draws the list in the page. */
      also: found && { ...found, open: also },
      /** The rail's thread facts (its last activity); none for a deleted post or one withheld from this reader. */
      facts,
      /** What the aside says of the post's community (-community.ts). */
      community: inCommunity,
    };
  });

/** What the loader hands the page; null from loadPost means there is no such post (404). `kind: 'gate'` is the NSFW gate in place of the post, `'removed'` that a site admin removed its community (410). */
export type PostPageData = NonNullable<Awaited<ReturnType<typeof loadPost>>>;
