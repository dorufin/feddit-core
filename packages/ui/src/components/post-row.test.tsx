import type { ActorRef, PostView } from '@feddit-core/schema/views';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { PostCard } from './post-card.tsx';
import { PostRow, type Density, type PostRowLabels } from './post-row.tsx';
import { avatarFailed, recordFailedAvatar, subscribeFailedAvatars } from './row-avatar.tsx';

const actor = (name: string, kind: 'Person' | 'Group'): ActorRef => ({
  id: `00000000-0000-7000-9000-00000000000${kind === 'Group' ? 1 : 2}`,
  apId: `https://feddit.test/${name}`,
  kind,
  name,
  displayName: null,
  local: true,
  handle: name,
});

const post: PostView = {
  id: '00000000-0000-7000-8000-000000000001',
  apId: 'https://feddit.test/post/1',
  title: 'A link post',
  url: 'https://example.com/article',
  urlContentType: null,
  // A remote host: rendering this as an <img> would send the viewer's address to it.
  thumbnailUrl: 'https://tracker.example/pixel.png',
  contentHtml: null,
  excerpt: null,
  author: actor('jun', 'Person'),
  // The raw avatar address: the row draws only the page's resolved `authorAvatarSrc`.
  authorIconUrl: 'https://tracker.example/avatar.png',
  authorBadge: null,
  community: actor('news', 'Group'),
  // The raw icon address: the row draws only the page's resolved `communityAvatarSrc`.
  communityIconUrl: 'https://tracker.example/icon.png',
  publishedAt: '2026-11-09T09:00:00Z',
  editedAt: null,
  sensitive: false,
  nsfl: false,
  locked: false,
  featured: false,
  featuredLocal: false,
  deleted: false,
  removed: false,
  counts: { upvotes: 3, downvotes: 0, comments: 0 },
  myVote: 0,
};

const labels: PostRowLabels = {
  vote: { group: 'Vote', up: 'Upvote', down: 'Downvote' },
  badges: { admin: 'admin', moderator: 'mod', op: 'OP' },
  pinned: 'Pinned',
  locked: 'Locked',
  nsfw: 'NSFW',
  nsfl: 'NSFL',
  removed: '[removed]',
  deleted: '[deleted]',
  comments: (count) => `${count} comments`,
  share: 'Share',
  hide: 'Hide',
  cover: { hidden: 'NSFW content hidden', show: 'Show' },
  expand: {
    showPicture: 'Show picture',
    hidePicture: 'Hide picture',
    showText: 'Show text',
    hideText: 'Hide text',
    none: 'Nothing to show here',
  },
};

const render = (thumbnailSrc: string | null, extra: Partial<PostView> = {}) =>
  renderToStaticMarkup(
    <PostRow
      post={{ ...post, ...extra }}
      density="compact"
      hrefs={{ post: '/post/1', community: '/c/news', author: '/u/jun' }}
      labels={labels}
      locale="en-US"
      thumbnailSrc={thumbnailSrc}
      authorAvatarSrc={null}
      authorInitial="J"
      communityAvatarSrc={null}
      communityInitial="N"
      now={new Date('2026-11-09T12:00:00Z')}
    />,
  );

test('the thumbnail loads from the resolved source, never from the post own URL', () => {
  const html = render('/media/proxy/signed/thumb');
  expect(html).toMatch(/<img [^>]*src="\/media\/proxy\/signed\/thumb"/);
  expect(html).not.toContain('tracker.example');
});

test('PostCard is still PostRow, for the routes that import it by its former name', () => {
  expect(PostCard).toBe(PostRow);
});

test('the thumbnail is a Mux Link to the post, out of the tab order and hidden from assistive technology', () => {
  const thumb = /<a [^>]*class="[^"]*pb-post__thumb[^"]*"[^>]*>/.exec(render('/media/proxy/signed/thumb'))?.[0];
  expect(thumb).toContain('muxui-link');
  expect(thumb).toContain('href="/post/1"');
  expect(thumb).toContain('tabindex="-1"');
  expect(thumb).toContain('aria-hidden="true"');
});

test('without a resolved source the tile shows the post kind’s glyph and loads nothing, whatever the post carries', () => {
  const link = render(null);
  expect(link).not.toContain('<img');
  expect(link).not.toContain('tracker.example');
  expect(link).toMatch(/class="[^"]*pb-post__thumb[^"]*"[^>]*>[^]*lucide-link/);
  expect(render(null, { url: null })).toMatch(/class="[^"]*pb-post__thumb[^"]*"[^>]*>[^]*lucide-text/);
  // Card draws no tile: a link without a picture has its link line alone.
  expect(renderWith(labels)).not.toContain('pb-post__thumb');
});

test('a sensitive post renders Classic’s cover in place of its tile’s picture: no image, a named Show', () => {
  const html = render('/media/proxy/signed/thumb', { sensitive: true });
  expect(html).toContain('data-hidden="true"');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('/media/proxy/signed/thumb');
  expect(html).toMatch(/<div class="pb-post__tile"><div class="pb-cover[^"]*"[^>]*data-size="thumb"/);
  expect(html).toContain('NSFW content hidden');
  // Disabled on the server: Show needs scripts.
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[^]*Show/);
});

test('a revealed sensitive post shows its picture and a Hide action; one the page keeps covered keeps it out', () => {
  const shown = renderToStaticMarkup(
    <PostRow
      post={{ ...post, sensitive: true }}
      density="card"
      hrefs={{ post: '/post/1', community: '/c/news', author: '/u/jun' }}
      labels={labels}
      locale="en-US"
      thumbnailSrc="/media/proxy/signed/thumb"
      authorAvatarSrc={null}
      authorInitial="J"
      communityAvatarSrc={null}
      communityInitial="N"
      cover={{ revealed: true }}
    />,
  );
  expect(shown).toContain('src="/media/proxy/signed/thumb"');
  expect(shown).toMatch(/<button[^>]*><span class="muxui-button__label">Hide<\/span><\/button>/);
  expect(shown).not.toContain('data-hidden');
});

test('the comments link is a Mux button link, named by the count: neutral in Card, ghost in Compact', () => {
  for (const [html, variant] of [
    [renderWith(labels), 'neutral'],
    [render(null), 'ghost'],
  ] as const) {
    const comments = /<a [^>]*pb-post__comments[^>]*>/.exec(html)?.[0] ?? '';
    expect(comments, variant).toContain('aria-label="0 comments"');
    expect(comments, variant).toContain('muxui-button');
    expect(comments, variant).toContain(`data-muxui-variant="${variant}"`);
    expect(comments, variant).toContain('href="/post/1"');
  }
});

test('a Card link post says where it goes in a link line; Compact on its tile, and after the title for screen readers', () => {
  const card = renderWith(labels);
  expect(card).toMatch(
    /<a [^>]*class="[^"]*pb-link-preview[^"]*"[^>]*href="https:\/\/example.com\/article"[^>]*rel="noopener noreferrer nofollow ugc"/,
  );
  expect(card).not.toContain('pb-post__domain');
  const compact = render(null);
  expect(compact).toMatch(/pb-post__tile-domain[^]*example\.com/);
  expect(compact).toMatch(/<span class="[^"]*pb-post__domain pb-sr[^"]*"><bdi dir="ltr">\(example\.com\)<\/bdi>/);
});

test('Compact’s expand toggle names what it opens and controls an empty region; a link has nothing to open', () => {
  const picture = render('/media/proxy/signed/thumb', { url: 'https://feddit.test/media/a.webp', urlContentType: 'image/webp' });
  const toggle = /<button[^>]*pb-post__expand[^>]*>/.exec(picture)?.[0] ?? '';
  expect(toggle).toContain('aria-label="Show picture"');
  expect(toggle).toContain('aria-expanded="false"');
  // Disabled on the server: it needs scripts.
  expect(toggle).toContain('disabled=""');
  const controls = /aria-controls="([^"]+)"/.exec(toggle)?.[1];
  expect(picture).toContain(`<div id="${controls}" class="pb-post__open" hidden=""></div>`);

  const text = render(null, { url: null, excerpt: 'A few words.' });
  expect(/<button[^>]*pb-post__expand[^>]*>/.exec(text)?.[0]).toContain('aria-label="Show text"');
  // The excerpt is not in the page until opened.
  expect(text).not.toContain('A few words.');

  const link = /<button[^>]*pb-post__expand[^>]*>/.exec(render('/media/proxy/signed/thumb'))?.[0] ?? '';
  expect(link).toContain('aria-label="Nothing to show here"');
  expect(link).not.toContain('aria-expanded');
  expect(link).not.toContain('aria-controls');
  expect(renderWith(labels)).not.toContain('pb-post__expand');
});

const renderWith = (labels: PostRowLabels, extra: Partial<PostView> = {}) =>
  renderToStaticMarkup(
    <PostRow
      post={{ ...post, ...extra }}
      density="card"
      hrefs={{ post: '/post/1', community: '/c/news', author: '/u/jun' }}
      labels={labels}
      locale="en-US"
      thumbnailSrc={null}
      authorAvatarSrc={null}
      authorInitial="J"
      communityAvatarSrc={null}
      communityInitial="N"
      now={new Date('2026-11-09T12:00:00Z')}
    />,
  );

// A screen reader moving between posts' controls must hear which post each belongs to.
test('the article is named by its heading, and the vote group by the post title through the pattern', () => {
  const html = renderWith({ ...labels, voteOn: (title) => `Vote on ${title}` });
  const id = /<article aria-labelledby="([^"]+)"/.exec(html)?.[1];
  expect(id).toBeTruthy();
  expect(html).toMatch(new RegExp(`<h2 class="[^"]*pb-post__title[^"]*" id="${id}"`));
  expect(html).toMatch(/<div aria-label="Vote on A link post"[^>]*role="group"/);
});

test('without a pattern the vote group still names the post, after the plain group name', () => {
  expect(renderWith(labels)).toMatch(/<div aria-label="Vote: A link post"[^>]*role="group"/);
  // A removed post is named as the card shows it, never by the title it hides.
  const removed = renderWith({ ...labels, voteOn: (title) => `Vote on ${title}` }, { removed: true });
  expect(removed).toMatch(/aria-label="Vote on \[removed\]"/);
  expect(removed).not.toContain('A link post');
});

test('a link post domain is a left-to-right isolated run with its directional controls neutralised', () => {
  const html = render(null, { url: 'https://example.com/a' });
  expect(html).toMatch(/<bdi dir="ltr">\(example\.com\)<\/bdi>/);
});

test('a title with a right-to-left override is an isolated run drawn without its directional controls', () => {
  // The vote group's name shows each control as the replacement mark, as the inbox's buttons do.
  const html = renderWith(labels, { title: 'Plain ‮evil⁦ title' });
  expect(html).toContain('<bdi>Plain evil title</bdi>');
  expect(html).toContain('aria-label="Vote: Plain \u203Devil\u203D title"');
  expect(html).not.toMatch(/[‪-‮⁦-⁩‎‏؜]/);
});

test('Share needs scripts: the server draws it disabled and marked to give way without them, in Card and Compact', () => {
  for (const density of ['card', 'compact'] as const) {
    const html = renderToStaticMarkup(
      <PostRow
        post={post}
        density={density}
        hrefs={{ post: '/post/1', community: '/c/news', author: '/u/jun' }}
        labels={labels}
        locale="en-US"
        thumbnailSrc={null}
        authorAvatarSrc={null}
        authorInitial="J"
        communityAvatarSrc={null}
        communityInitial="N"
        now={new Date('2026-11-09T12:00:00Z')}
        onShare={() => undefined}
      />,
    );
    const share = /<button[^>]*aria-label="Share"[^>]*>/.exec(html)?.[0] ?? '';
    expect(share, density).toMatch(/\sdisabled=""/);
    expect(share, density).toMatch(/class="[^"]*\bpb-post__share\b/);
  }
});

/** The author link's own markup, the community link's and the meta line's, from a row drawn in `density`. */
function authorOf(
  density: Density,
  avatar: string | null,
  extra: { hideCommunity?: boolean; hideAuthor?: boolean; communityAvatarSrc?: string | null } = {},
) {
  const html = renderToStaticMarkup(
    <PostRow
      post={post}
      density={density}
      hrefs={{ post: '/post/1', community: '/c/news', author: '/u/jun' }}
      labels={labels}
      locale="en-US"
      thumbnailSrc={null}
      authorAvatarSrc={avatar}
      authorInitial="J"
      communityAvatarSrc={null}
      communityInitial="N"
      now={new Date('2026-11-09T12:00:00Z')}
      {...extra}
    />,
  );
  return {
    link: /<a [^>]*class="[^"]*pb-post__author[^"]*"[^>]*href="\/u\/jun"[^>]*>([^]*?)<\/a>/.exec(html)?.[1] ?? '',
    community: /<a [^>]*class="[^"]*pb-post__community[^"]*"[^>]*href="\/c\/news"[^>]*>([^]*?)<\/a>/.exec(html)?.[1] ?? '',
    meta: /<div class="[^"]*pb-post__meta[^"]*">([^]*?)<\/div>/.exec(html)?.[1] ?? '',
  };
}

test('in every density the avatar leads the handle inside the author link, hidden from assistive technology', () => {
  for (const density of ['card', 'compact'] as const) {
    const { link } = authorOf(density, '/media/proxy/signed/avatar');
    expect(link, density).toMatch(/^<span aria-hidden="true" class="muxui-avatar[^"]*pb-post__avatar/);
    expect(link.indexOf('muxui-avatar'), density).toBeLessThan(link.indexOf('pb-handle'));
    expect(link, density).toMatch(/<img [^>]*alt="" [^>]*src="\/media\/proxy\/signed\/avatar"/);
    expect(link, density).toMatch(/<img [^>]*loading="lazy"[^>]*decoding="async"/);
    expect(link, density).not.toContain('tracker.example');
  }
});

test('without a picture the avatar shows the initial and loads nothing', () => {
  const { link } = authorOf('compact', null);
  expect(link).not.toContain('<img');
  expect(link).toMatch(/<span class="muxui-avatar__fallback"[^>]*>J<\/span>/);
});

test('on a community own page the row leads with the avatar', () => {
  const { meta } = authorOf('compact', null, { hideCommunity: true });
  expect(meta).toMatch(
    /^<div class="pb-meta-line"><span class="pb-meta-part pb-post__by"><a [^>]*pb-post__author[^>]*><span aria-hidden="true" class="muxui-avatar/,
  );
});

test('on the author own page the row leaves them out, and one dot parts the community from the age', () => {
  for (const density of ['card', 'compact'] as const) {
    const { link, community, meta } = authorOf(density, null, { hideAuthor: true });
    expect(link, density).toBe('');
    expect(community, density).toContain('pb-handle');
    // The stylesheet draws a dot before every part but the first.
    expect(meta.match(/pb-meta-part/g), density).toHaveLength(2);
  }
});

test('a failed avatar address is kept for half a minute, and rows are told', () => {
  const src = `/media/proxy/signed/failed-${Math.random()}`;
  const told: number[] = [];
  const stop = subscribeFailedAvatars(() => told.push(1));
  expect(avatarFailed(src)).toBe(false);
  recordFailedAvatar(src, 1_000);
  expect([avatarFailed(src, 1_000), avatarFailed(src, 1_000 + 29_999), avatarFailed(src, 1_000 + 30_000)]).toEqual([true, true, false]);
  expect(avatarFailed('/media/proxy/signed/other', 1_000)).toBe(false);
  expect(told).toHaveLength(1);
  stop();
  recordFailedAvatar(src);
  expect(told).toHaveLength(1);
  // The server never records one, so a page is always drawn with its pictures.
  expect(authorOf('compact', src).link).toMatch(/<img [^>]*src="\/media\/proxy\/signed\/failed-/);
});

test("in every density the community's avatar leads its handle inside the community link, as the author's does", () => {
  for (const density of ['card', 'compact'] as const) {
    const { community } = authorOf(density, null, { communityAvatarSrc: '/media/proxy/signed/icon' });
    expect(community, density).toMatch(/^<span aria-hidden="true" class="muxui-avatar[^"]*pb-post__avatar/);
    expect(community.indexOf('muxui-avatar'), density).toBeLessThan(community.indexOf('pb-handle'));
    expect(community, density).toMatch(/<img [^>]*alt="" [^>]*src="\/media\/proxy\/signed\/icon"/);
    expect(community, density).toMatch(/<img [^>]*loading="lazy"[^>]*decoding="async"/);
    expect(community, density).not.toContain('tracker.example');
  }
  // Without an icon it shows the initial and loads nothing.
  const { community } = authorOf('compact', null);
  expect(community).not.toContain('<img');
  expect(community).toMatch(/<span class="muxui-avatar__fallback"[^>]*>N<\/span>/);
});
