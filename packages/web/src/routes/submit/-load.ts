import { communityAside } from '@feddit-core/core/communities/aside';
import { communityLines, moderatedAmong, readCommunity } from '@feddit-core/core/communities/read';
import { composerCommunity } from '@feddit-core/core/communities/start';
import { shows, showNsfw } from '@feddit-core/core/communities/gate';
import { localHandles } from '@feddit-core/core/identity/handles';
import { readPost } from '@feddit-core/core/posts/read';
import { readSetting } from '@feddit-core/core/settings/read';
import { Uuid } from '@feddit-core/schema/ids';
import { markdownMaxLength } from '@feddit-core/schema/markdown';
import type { SessionView } from '@feddit-core/schema/session';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, getRequestHeader } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { DEFAULT_LOCALE, negotiateLocale } from '../../i18n/negotiate.ts';
import { translate } from '../../i18n/translate.ts';
import { clientIp, pageSession, principalOf, sameOrigin } from '../../server/auth.ts';
import { createMarkdownRenderer, type MarkdownRenderer } from '../../server/markdown.ts';
import { readsOnly } from '../../shell/kept-pages.ts';
import { requestNsfw } from '../c/-gate.ts';
import { aboutHtml, communityDetails } from '../c/-details.ts';
import { postMedia } from '../post/-page-data.ts';
import { alreadyThere } from '../-cross-posts/discussions.ts';
import { crossPosted } from './-cross.ts';
import { httpUrl, isUploaded } from './-fields.ts';
import { readFlash } from './-flash.ts';
import { cardDeps, readLinkCard } from './-link-card.ts';
import { composerViewer, pickerFor } from './-picker.ts';
import type { ChooserLine, CommunityPanel, ComposerData, EditTarget, Kept, LinkCardData } from './-types.ts';
import { input } from '../../server/input.ts';

// What the composer loads: the communities the person may pick, the panel of the chosen one, the post being edited,
// and while it is written the chooser's pictures and lines, a link's card and the text's preview.

async function panelFor(communityId: string, viewer: SessionView, renderer: MarkdownRenderer): Promise<CommunityPanel | null> {
  if (!Uuid.allows(communityId)) return null;
  // Removed, deleted, age-gated for someone who has not declared 16+, or hidden by the directory's
  // block rules (theirs, or this server's for its host): it does not exist for them. Any other is
  // shown, and says whether they may post there.
  const seen = await composerCommunity(composerViewer(viewer), communityId);
  if (!seen) return null;
  const { actor } = seen;
  const staff = !seen.postingRestrictedToMods || viewer.siteRole === 'admin' ? null : moderatedAmong(viewer.actorId, [actor.id]);
  const [community, moderated] = await Promise.all([communityAside(actor, { actorId: viewer.actorId, siteRole: viewer.siteRole }), staff]);
  if (!community || community.blocked) return null;
  const content = { kind: 'actor', id: actor.id, apId: actor.apId } as const;
  const { title, initial, stats } = communityDetails(community, negotiateLocale(getRequestHeader('accept-language')));
  return {
    id: actor.id,
    handle: actor.handle,
    title,
    initial,
    picture: renderer.image(community.iconUrl, content, { avatar: true }),
    about: aboutHtml(community.about, content, renderer),
    stats,
    warning: seen.postingWarning,
    // An NSFL community marks every post sensitive too (createPost).
    sensitive: seen.sensitive || seen.nsfl,
    // A banned person has no subscription to offer (communityAside).
    closed: community.follow === null ? 'banned' : moderated && !moderated.has(actor.id) ? 'mods' : null,
  };
}

/** The author's own post, for the edit form; why it cannot be edited otherwise. */
async function editTarget(
  id: string,
  viewer: SessionView,
  renderer: MarkdownRenderer,
): Promise<EditTarget | 'not-found' | 'not-author' | 'deleted' | 'removed' | 'gated'> {
  const page = await readPost(id, { actorId: viewer.actorId, siteRole: viewer.siteRole }, undefined, showNsfw);
  if (!page) return 'not-found';
  const { view } = page;
  // Someone else's post is not the viewer's to see in an edit form, whatever the page shows them.
  if (view.author.id !== viewer.actorId) return 'not-author';
  if (view.deleted) return 'deleted';
  if (view.removed) return 'removed';
  // A sensitive post withholds its words from someone without a 16+ declaration; an edit would save blanks over them.
  if (page.gate === 'sign-in' || page.gate === 'age') return 'gated';
  const [community, { origin }] = await Promise.all([readCommunity({ id: view.community.id }), localHandles()]);
  const { thumbnail, image } = postMedia(view, renderer);
  const uploaded = view.url !== null && isUploaded(view.url, origin);
  return {
    id: view.id,
    community: view.community.id,
    title: view.title,
    url: view.url,
    // A picture elsewhere is a link like any other: its address can be changed.
    thumbnail: uploaded ? thumbnail : (thumbnail ?? image),
    image: uploaded ? image : null,
    bodyMd: page.body?.kind === 'markdown' ? page.body.source : '',
    // A community age-gated as sensitive marks every post in it; the post's own flag is the rest.
    sensitive: view.sensitive || community?.sensitive === true || community?.nsfl === true,
  };
}

/**
 * The post `id` as a cross-post starts from it; null for one the person cannot read as any member would (gone, gated, or
 * removed, also where they moderate), so its id gives nothing of it away: they get an empty form. An NSFW post under Hide
 * NSFW gives its title and link, which the person came with, without its words, as its own page shows them none.
 */
async function crossSource(id: string, viewer: SessionView, renderer: MarkdownRenderer): Promise<Kept | null> {
  const page = await readPost(id, { actorId: viewer.actorId, siteRole: viewer.siteRole, asMember: true }, undefined, showNsfw);
  if (!page || page.gate !== 'none' || page.view.deleted || page.view.removed) return null;
  const { view, altText } = page;
  const hidden = (view.sensitive || view.nsfl) && !shows(requestNsfw(), view.community.id);
  const body = hidden ? null : page.body;
  return crossPosted(
    { view, altText: hidden ? null : altText },
    body?.kind === 'html' ? { ...body, html: renderer.sanitize(body.html, { baseUrl: body.baseUrl }).html } : body,
    (source) => translate(DEFAULT_LOCALE, 'composer', 'cross.from', { source }),
  );
}

/**
 * The composer's data for the signed-in person: for a new post, the picker and (with
 * `community`, an id or a handle) the community to start in, or (`crosspost`, a post's id) that post's
 * words and link; for an edit, the post and its community.
 */
export const loadComposer = createServerFn({ method: 'GET' })
  .validator(
    input(
      type({
        'edit?': 'string | undefined',
        'community?': 'string | undefined',
        'flash?': 'string | undefined',
        'crosspost?': 'string | undefined',
      }),
    ),
  )
  .handler(async ({ data }): Promise<ComposerData> => {
    const session = await pageSession();
    if (!session) return { status: 'unavailable', reason: 'signed-out' };
    const { view } = session;
    const renderer = await createMarkdownRenderer();
    const target = data.edit === undefined ? null : await editTarget(data.edit, view, renderer);
    if (typeof target === 'string') return { status: 'unavailable', reason: target };
    // What a refused post had typed (without JavaScript), kept for this person by the POST handler.
    const refused = readFlash(data.flash, view.actorId);
    const source = !refused && !target && data.crosspost !== undefined ? await crossSource(data.crosspost, view, renderer) : null;
    const kept = refused ?? source;
    // An edit's own community; else the one the words were meant for, then the one asked for in the URL, where the person may post.
    const { communities, truncated, selected } = await pickerFor(view, {
      edit: target ? target.community : null,
      wanted: [kept?.community, data.community],
    });
    const [uploads, previews, panel, already] = await Promise.all([
      readSetting('uploads.enabled'),
      readSetting('remote_media.enabled'),
      selected ? panelFor(selected, view, renderer) : null,
      !target && kept && httpUrl(kept.url.trim())
        ? alreadyThere(kept.url.trim(), { actorId: view.actorId, siteRole: view.siteRole })
        : null,
    ]);
    return {
      status: 'ready',
      actorId: view.actorId,
      communities,
      pickerTruncated: truncated,
      selected,
      panel,
      uploads,
      previews,
      edit: target,
      kept,
      crossPosted: source !== null,
      already,
    };
  });

/**
 * The panel for a community picked in the form; `panel` is null for one that does not exist for
 * this viewer (removed, deleted, age-gated without a 16+ declaration, blocked) or without a session. Wrapped
 * because a server function that returns a bare null is answered with a 500.
 */
export const loadCommunityPanel = createServerFn({ method: 'GET' })
  .validator(input(type({ id: 'string' })))
  .handler(async ({ data }): Promise<{ panel: CommunityPanel | null }> => {
    const session = await pageSession();
    return { panel: session ? await panelFor(data.id, session.view, await createMarkdownRenderer()) : null };
  });

/**
 * What the chooser adds to its rows, by community id, asked for as it opens. `chosen` is the community the form is in,
 * which the list may hold for the form alone. The list is made again here, so nothing is told of a community the
 * person could not see.
 */
export const loadChooser = createServerFn({ method: 'GET' })
  .validator(input(type({ 'chosen?': 'string | undefined' })))
  .handler(async ({ data }): Promise<Record<string, ChooserLine>> => {
    const session = await pageSession();
    if (!session) return {};
    const { communities } = await pickerFor(session.view, { edit: null, wanted: [data.chosen] });
    const [renderer, lines] = await Promise.all([createMarkdownRenderer(), communityLines(communities.map(({ id }) => Uuid.assert(id)))]);
    return Object.fromEntries(
      lines.map(({ id, apId, iconUrl, about }) => [
        id,
        { picture: renderer.image(iconUrl, { kind: 'actor', id, apId }, { avatar: true }), about },
      ]),
    );
  });

/** A link's card (-link-card.ts). A POST, so the address someone is writing about stays out of the server's own address. */
export const loadLinkCard = createServerFn({ method: 'POST' })
  .middleware([readsOnly])
  .validator(input(type({ url: 'string <= 2000' })))
  .handler(async ({ data }): Promise<LinkCardData> => {
    const request = getRequest();
    const session = sameOrigin(request) ? await pageSession() : null;
    if (!session || !httpUrl(data.url)) return { title: null, picture: null };
    const { image } = await createMarkdownRenderer();
    return readLinkCard({ principal: principalOf(session.view), ip: clientIp(request) }, data.url, { ...cardDeps, image });
  });

/**
 * Preview: the server renders the body with the renderer the post page uses, so what shows
 * here is what gets published. `postId` is given when editing, so footnote anchors carry the
 * id the published page gives them; a new post has none yet. A signed-out or cross-site call answers null.
 */
export const previewBody = createServerFn({ method: 'POST' })
  .middleware([readsOnly])
  .validator(input(type({ source: `string <= ${markdownMaxLength}`, 'postId?': Uuid })))
  .handler(async ({ data }): Promise<{ html: string } | null> => {
    const session = sameOrigin(getRequest()) ? await pageSession() : null;
    if (!session) return null;
    const { html } = (await createMarkdownRenderer()).render(data.source, data.postId ? { idPrefix: data.postId } : {});
    return { html };
  });
