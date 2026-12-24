import { cookieNames } from '@feddit-core/core/site-names';
import { describe, expect, test, vi } from 'vitest';

// The composer's panel loader itself (its handler, with createServerFn handing it back as it is):
// a community the person could not see (core's composerCommunity, tested in communities/start.test.ts)
// sends no panel.

vi.mock('@tanstack/react-start', () => {
  const built = { validator: () => ({ handler: <F>(fn: F) => fn }) };
  return {
    createServerFn: () => ({ ...built, middleware: () => built }),
    createMiddleware: () => ({ client: () => ({}) }),
  };
});
vi.mock('@tanstack/react-start/server', () => ({
  getRequest: () => new Request('https://feddit.test/submit', { headers: { cookie: state.cookie } }),
  getRequestHeader: () => 'en',
}));
vi.mock('../../server/auth.ts', () => ({
  pageSession: async () => ({ view: { actorId: 'me', siteRole: 'user', ageDeclaredAt: '2026-01-01T00:00:00.000Z' } }),
  sameOrigin: () => true,
  principalOf: () => ({}),
  clientIp: () => null,
}));
vi.mock('../../server/markdown.ts', () => ({
  createMarkdownRenderer: async () => ({
    render: () => ({ html: '<p>Rendered</p>', excerpt: '' }),
    sanitize: (html: string) => ({ html: `sanitised ${html}`, excerpt: '' }),
    image: (url: string | null) => url && `/media/proxy/${url}`,
  }),
}));
const state = vi.hoisted(() => ({
  blocked: false,
  restricted: false,
  follow: 'none' as string | null,
  url: '',
  cookie: '',
  page: {},
  asked: [] as unknown[],
}));
vi.mock('@feddit-core/core/communities/read', () => ({
  moderatedAmong: async () => new Set(),
  readCommunity: async () => null,
  communityLines: async () => [],
}));
vi.mock('./-link-card.ts', () => ({ cardDeps: {}, readLinkCard: async () => ({ title: null, picture: null }) }));
vi.mock('@feddit-core/core/communities/aside', () => ({
  communityAside: async (actor: { id: string }) => ({
    blocked: false,
    actor,
    about: { kind: 'html', html: '<h2>Rules</h2><p>Be kind</p>', baseUrl: 'https://lemmy.test/c/lab' },
    iconUrl: 'https://lemmy.test/icon.png',
    subscribers: 1204,
    postCount: null,
    home: 'lemmy.test',
    moderators: [],
    follow: state.follow,
  }),
}));
vi.mock('@feddit-core/core/communities/start', () => ({
  composerCommunity: async () =>
    state.blocked
      ? null
      : {
          actor: {
            id: '019a0000-0000-7000-8000-0000000c0111',
            apId: 'https://lemmy.test/c/lab',
            kind: 'Group',
            name: 'lab',
            displayName: null,
            local: false,
            handle: 'lab@lemmy.test',
          },
          postingWarning: 'Read them first',
          postingRestrictedToMods: state.restricted,
          sensitive: false,
          nsfl: false,
        },
}));
vi.mock('@feddit-core/core/identity/handles', () => ({ localHandles: async () => ({ origin: 'https://feddit.test' }) }));
vi.mock('@feddit-core/core/posts/read', () => ({
  readPost: async (...asked: unknown[]) => {
    state.asked = asked;
    const { view = {}, ...page } = state.page as { view?: object };
    return {
      view: {
        id: '019a0000-0000-7000-8000-000000000b05',
        apId: 'https://feddit.test/post/1',
        title: 'A picture',
        url: state.url,
        urlContentType: 'image/png',
        thumbnailUrl: null,
        author: { id: 'me' },
        community: { id: '019a0000-0000-7000-8000-0000000c0111', name: 'lab', displayName: 'Lab', local: false, handle: 'lab@lemmy.test' },
        ...view,
      },
      body: null,
      altText: null,
      gate: 'none',
      ...page,
    };
  },
}));
vi.mock('../-cross-posts/discussions.ts', () => ({ alreadyThere: async () => ({ now: '', posts: {} }) }));
vi.mock('@feddit-core/core/settings/read', () => ({ readSetting: async () => true }));
vi.mock('./-picker.ts', () => ({
  composerViewer: () => ({ actorId: 'me', declared: true }),
  pickerFor: async () => ({ communities: [], truncated: false, selected: null }),
}));
const { loadCommunityPanel, loadComposer } = await import('./-load.ts');

describe("a community's panel", () => {
  const panel = async (blocked: boolean) => {
    state.blocked = blocked;
    return (await loadCommunityPanel({ data: { id: '019a0000-0000-7000-8000-0000000c0111' } })).panel;
  };

  test('is not sent for a community the person could not see', async () => {
    expect(await panel(true)).toBeNull();
  });

  test('is sent, with its whole description sanitised and its picture through the proxy, otherwise', async () => {
    expect(await panel(false)).toEqual({
      id: '019a0000-0000-7000-8000-0000000c0111',
      handle: 'lab@lemmy.test',
      title: 'lab',
      initial: 'L',
      picture: '/media/proxy/https://lemmy.test/icon.png',
      about: 'sanitised <h2>Rules</h2><p>Be kind</p>',
      stats: [{ key: 'subscribers', label: 'Subscribers here', value: '1,204' }],
      warning: 'Read them first',
      sensitive: false,
      closed: null,
    });
  });

  test('says why it does not take the person’s post: a ban before its mods-only rule', async () => {
    state.restricted = true;
    expect(await panel(false)).toMatchObject({ closed: 'mods' });
    state.follow = null;
    expect(await panel(false)).toMatchObject({ closed: 'banned' });
  });
});

test('an edited picture is fixed when it was uploaded here; one elsewhere is a link that shows it', async () => {
  const target = async (url: string) => {
    state.url = url;
    const data = await loadComposer({ data: { edit: '019a0000-0000-7000-8000-000000000b05' } });
    return data.status === 'ready' ? { image: data.edit?.image, thumbnail: data.edit?.thumbnail } : data;
  };
  const here = 'https://feddit.test/media/019a0000-0000-7000-8000-0000000000aa';
  expect(await target(here)).toEqual({ image: `/media/proxy/${here}`, thumbnail: null });
  for (const url of ['https://img.test/media/a.png', 'https://feddit.test/icon.png'])
    expect(await target(url)).toEqual({ image: null, thumbnail: `/media/proxy/${url}` });
});

describe('a post to cross-post', () => {
  const crossPost = async (page: object, cookie = '') => {
    Object.assign(state, { url: 'https://img.test/a.png', page, cookie });
    const data = await loadComposer({ data: { crosspost: '019a0000-0000-7000-8000-000000000b05' } });
    return data.status === 'ready' ? { kept: data.kept, crossPosted: data.crossPosted } : data;
  };
  const written = { body: { kind: 'markdown', source: 'Its words.' }, altText: 'What it shows' };
  const from = 'Cross-posted from [Lab (lemmy.test)](https://feddit.test/post/1)';

  test('gives its title, link, words and alt text; it is read as any member reads it, with NSFW shown', async () => {
    expect(await crossPost(written)).toEqual({
      crossPosted: true,
      kept: expect.objectContaining({
        title: 'A picture',
        url: 'https://img.test/a.png',
        body: `${from}\n\n> Its words.`,
        alt: 'What it shows',
      }),
    });
    expect(state.asked[1]).toEqual({ actorId: 'me', siteRole: 'user', asMember: true });
  });

  test.each([
    ['removed', { view: { removed: true } }],
    ['deleted', { view: { deleted: true } }],
    ['NSFW, without a 16+ declaration', { gate: 'age', view: { sensitive: true } }],
  ])('one that is %s is no source: an empty form', async (_, page) => {
    expect(await crossPost({ ...written, ...page })).toEqual({ crossPosted: false, kept: null });
  });

  test('an NSFW one gives title and link alone under Hide NSFW, and its words once NSFW is shown', async () => {
    const page = { ...written, view: { sensitive: true } };
    const { nsfwAlways } = cookieNames();
    expect(await crossPost(page)).toMatchObject({
      kept: { title: 'A picture', url: 'https://img.test/a.png', body: from, alt: '', nsfw: true },
    });
    expect(await crossPost(page, `${nsfwAlways}=show`)).toMatchObject({ kept: { body: `${from}\n\n> Its words.`, alt: 'What it shows' } });
  });
});
