import { renderMarkdown } from '@feddit-core/core/markdown/render';
import { sanitizeRemoteHtml } from '@feddit-core/core/markdown/sanitize';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { diff } from '../test/diff.ts';
import { activityToWire, announceJson } from './activity.ts';
import { actorFromWire, actorToWire } from './actor.ts';
import { commentFromNote, commentToNote, IMAGE_TYPE, postFromPage, postToPage } from './content.ts';
import { fromWire, toWire } from './document.ts';
import { jsonWithoutNul, MappingError } from './json.ts';
import type { PostRecord } from './records.ts';
import { LEMMY_CONTEXT, PUBLIC } from './vocabulary.ts';

const community = 'https://feddit.test/ap/c.news';
const post: PostRecord = {
  apId: 'https://feddit.test/ap/post/1',
  authorApId: 'https://feddit.test/ap/u.alice',
  communityApId: community,
  title: 'Hallo',
  url: null,
  urlContentType: null,
  altText: null,
  thumbnailUrl: null,
  bodyMd: 'Hallo **Welt**',
  contentHtml: '<p>Hallo <strong>Welt</strong></p>',
  language: 'de',
  sensitive: false,
  nsfl: false,
  locked: null,
  featuredCommunity: null,
  publishedAt: new Date('2026-11-08T00:00:00.000Z'),
  editedAt: null,
  raw: null,
};

describe('outbound mapping', () => {
  it('sends the Lemmy vocabulary on every Page and the Public IRI in to', () => {
    expect(postToPage(post)).toMatchObject({
      to: [community, PUBLIC],
      cc: [],
      commentsEnabled: true,
      stickied: false,
      sensitive: false,
      language: { identifier: 'de', name: 'Deutsch' },
      attachment: [],
      nsfl: false,
      audience: community,
    });
    expect(postToPage({ ...post, locked: true, featuredCommunity: true })).toMatchObject({ commentsEnabled: false, stickied: true });
    const envelope = { id: 'https://feddit.test/ap/activity/2', actorApId: post.authorApId, communityApId: community, raw: null };
    expect(activityToWire({ ...envelope, type: 'Delete', objectApId: post.apId, reason: null })).toMatchObject({
      to: [PUBLIC],
      cc: [community],
    });
    expect(activityToWire({ ...envelope, type: 'Create', object: { type: 'Page', post } })).toMatchObject({
      to: [PUBLIC],
      cc: [community],
      audience: community,
    });
  });

  it('sends the page a person reads as url, only when the record has one', () => {
    const pageUrl = 'https://feddit.test/post/1';
    const note = { type: 'Note', id: 'https://feddit.test/ap/comment/1', attributedTo: post.authorApId, inReplyTo: post.apId };
    const person = { type: 'Person', id: post.authorApId, preferredUsername: 'alice', inbox: `${post.authorApId}/inbox` };
    const comment = commentFromNote({ ...note, url: pageUrl });
    const actor = actorFromWire({ ...person, url: pageUrl });
    expect([postToPage({ ...post, pageUrl }), commentToNote({ ...comment, pageUrl }), actorToWire({ ...actor, pageUrl })]).toEqual([
      expect.objectContaining({ url: pageUrl }),
      expect.objectContaining({ url: pageUrl }),
      expect.objectContaining({ url: pageUrl }),
    ]);
    // Reading a peer's url never sets it, so theirs is not sent on as ours.
    for (const document of [postToPage(post), commentToNote(comment), actorToWire(actor)]) expect(document).not.toHaveProperty('url');
  });

  it("embeds another server's activity in an Announce untouched", () => {
    const inner = { id: 'https://lemmy.test/activities/like/1', type: 'Like', to: 'https://x.test/single' };
    const announce = announceJson('https://feddit.test/ap/activity/3', community, inner);
    expect(announce.object).toBe(inner);
    expect(announce).toMatchObject({ actor: community, to: [PUBLIC], cc: [`${community}/followers`] });
  });
});

describe('inbound mapping', () => {
  it('reads a Page without commentsEnabled or stickied as unknown, not as false', () => {
    const page = {
      type: 'Page',
      id: 'https://lemmy.test/post/1',
      attributedTo: 'https://lemmy.test/u/a',
      name: 'x',
      audience: 'https://lemmy.test/c/lab',
    };
    expect(postFromPage(page)).toMatchObject({ locked: null, featuredCommunity: null });
    expect(postFromPage({ ...page, commentsEnabled: false, stickied: true })).toMatchObject({ locked: true, featuredCommunity: true });
  });

  it('refuses what it cannot map with a MappingError that names the problem', () => {
    const page = { type: 'Page', id: 'https://x.test/p/1', attributedTo: 'https://x.test/u/a', name: 'x', to: [PUBLIC] };
    expect(() => postFromPage(page)).toThrow(new MappingError('Page https://x.test/p/1 names no community'));
    expect(() => actorFromWire({ type: 'Person', id: 'not a url', preferredUsername: 'a', inbox: 'https://x.test/inbox' })).toThrow(
      /actor: id must be a URL/,
    );
  });

  it('refuses activities nested past the depth bound instead of recursing into them', () => {
    const like = {
      type: 'Like',
      id: 'https://lemmy.test/activities/like/1',
      actor: 'https://lemmy.test/u/a',
      object: 'https://lemmy.test/post/1',
    };
    const undo = (object: object, index: number) => ({
      type: 'Undo',
      id: `https://lemmy.test/activities/undo/${index}`,
      actor: like.actor,
      object,
    });
    const announce = (object: object) => ({
      type: 'Announce',
      id: 'https://lemmy.test/activities/announce/1',
      actor: 'https://lemmy.test/c/lab',
      object,
    });
    expect(fromWire(announce(undo(like, 1)))).toMatchObject({ kind: 'activity', activity: { type: 'Announce', object: { type: 'Undo' } } });
    expect(fromWire(announce(undo(undo(like, 1), 2)))).toMatchObject({ kind: 'activity' });
    expect(() => fromWire(announce(undo(undo(undo(like, 1), 2), 3)))).toThrow(new MappingError('activities nest more than 3 deep'));
    let deep: object = like;
    for (let index = 0; index < 100_000; index++) deep = undo(deep, index);
    expect(() => fromWire(deep)).toThrow(MappingError);
  });
});

describe('actor edits', () => {
  it("maps Lemmy's Update of a Group to the community's record and back unchanged", () => {
    const id = 'https://lemmy.lab.test/c/lab';
    const group = {
      type: 'Group',
      id,
      preferredUsername: 'lab',
      inbox: `${id}/inbox`,
      followers: `${id}/followers`,
      publicKey: { id: `${id}#main-key`, owner: id, publicKeyPem: '-----BEGIN PUBLIC KEY-----\nMIIB\n-----END PUBLIC KEY-----\n' },
      name: 'Lemmy lab',
      sensitive: false,
      attributedTo: `${id}/moderators`,
      postingRestrictedToMods: false,
      outbox: `${id}/outbox`,
      endpoints: { sharedInbox: 'https://lemmy.lab.test/inbox' },
      featured: `${id}/featured`,
      language: [],
      published: '2026-11-08T02:25:32.170964Z',
    };
    const update = {
      '@context': LEMMY_CONTEXT,
      id: 'https://lemmy.lab.test/activities/update/1',
      type: 'Update',
      actor: 'https://lemmy.lab.test/u/lemmyadmin',
      to: [PUBLIC],
      object: group,
      cc: [id],
      audience: id,
    };
    const mapped = fromWire(update);
    expect(mapped).toMatchObject({
      kind: 'activity',
      activity: { type: 'Update', object: { type: 'Actor', actor: { kind: 'Group', name: 'lab' } } },
    });
    // Lemmy sends neither nsfl nor search consent; feddit-core always does (test/vocabulary.ts).
    expect(diff(update, toWire(mapped)).map(({ change, path }) => `${change} ${path}`)).toEqual([
      'added object.discoverable',
      'added object.indexable',
      'added object.nsfl',
    ]);
  });
});

describe('the fields of migration 0002', () => {
  const page = {
    type: 'Page',
    id: 'https://lemmy.test/post/2',
    attributedTo: 'https://lemmy.test/u/a',
    to: ['https://lemmy.test/c/lab', PUBLIC],
    cc: [],
    name: 'A cat',
    mediaType: 'text/html',
    sensitive: false,
    nsfl: false,
    commentsEnabled: true,
    stickied: false,
    audience: 'https://lemmy.test/c/lab',
  };
  const roundTrip = (json: object) => diff(json, toWire(fromWire(json))).filter(({ path }) => path !== '@context');

  it("maps Lemmy's Image attachment with its media type and alt text, and back", () => {
    const image = {
      ...page,
      attachment: [{ type: 'Image', url: 'https://lemmy.test/pictrs/image/cat.webp', mediaType: 'image/webp', name: 'A cat asleep' }],
    };
    expect(postFromPage(image)).toMatchObject({
      url: 'https://lemmy.test/pictrs/image/cat.webp',
      urlContentType: 'image/webp',
      altText: 'A cat asleep',
    });
    expect(roundTrip(image)).toEqual([]);
  });

  it("maps PieFed's Image attachment without a media type as an image post, and back", () => {
    const image = { ...page, attachment: [{ type: 'Image', url: 'https://piefed.test/static/cat.png', name: 'A cat' }] };
    expect(postFromPage(image)).toMatchObject({ urlContentType: IMAGE_TYPE, altText: 'A cat' });
    expect(roundTrip(image)).toEqual([]);
  });

  it('sends an image post as an Image with mediaType and name, a link post as a Link', () => {
    const image = postToPage({ ...post, url: 'https://feddit.test/pictrs/a.png', urlContentType: 'image/png', altText: 'A chart' });
    expect(image.attachment).toEqual([{ type: 'Image', url: 'https://feddit.test/pictrs/a.png', mediaType: 'image/png', name: 'A chart' }]);
    const link = postToPage({ ...post, url: 'https://example.org/a', urlContentType: 'text/html; charset=utf-8', altText: null });
    expect(link.attachment).toEqual([{ href: 'https://example.org/a', type: 'Link', mediaType: 'text/html; charset=utf-8' }]);
  });

  it('maps the preview image and nsfl of a link post, and back', () => {
    const linked = {
      ...page,
      nsfl: true,
      attachment: [{ type: 'Link', href: 'https://example.org/story' }],
      image: { type: 'Image', url: 'https://lemmy.test/pictrs/image/preview.jpg' },
    };
    expect(postFromPage(linked)).toMatchObject({
      url: 'https://example.org/story',
      urlContentType: null,
      altText: null,
      thumbnailUrl: 'https://lemmy.test/pictrs/image/preview.jpg',
      nsfl: true,
    });
    expect(roundTrip(linked)).toEqual([]);
  });

  it("maps a PieFed Group's languages, nsfl, posting warning and search consent, and back", () => {
    const id = 'https://piefed.test/c/cats';
    const group = {
      type: 'Group',
      id,
      preferredUsername: 'cats',
      inbox: `${id}/inbox`,
      attributedTo: `${id}/moderators`,
      sensitive: false,
      nsfl: true,
      postingRestrictedToMods: false,
      postingWarning: 'Cats only',
      discoverable: false,
      indexable: false,
      language: [
        { identifier: 'und', name: 'Undetermined' },
        { identifier: 'en', name: 'English' },
      ],
    };
    expect(actorFromWire(group)).toMatchObject({
      nsfl: true,
      postingWarning: 'Cats only',
      discoverable: false,
      indexable: false,
      languages: ['und', 'en'],
    });
    expect(roundTrip(group)).toEqual([]);
  });

  it('reads absent search consent as the columns default and sends it on every actor', () => {
    const person = { type: 'Person', id: 'https://lemmy.test/u/a', preferredUsername: 'a', inbox: 'https://lemmy.test/u/a/inbox' };
    expect(actorFromWire(person)).toMatchObject({ discoverable: true, indexable: true, nsfl: false, languages: [] });
    expect(roundTrip({ ...person, discoverable: false, indexable: true })).toEqual([]);
  });
});

describe('optional fields sent as null', () => {
  const author = 'https://shore.example/u/pearl';
  const content = {
    attributedTo: author,
    audience: 'https://shore.example/c/harbour',
    content: '<p>hi</p>',
    mediaType: null,
    source: { content: 'hi', mediaType: null },
    language: { identifier: 'en', name: null },
    contentMap: null,
    published: null,
    updated: null,
  };

  it('reads a post as if they were absent', () => {
    const page = {
      ...content,
      type: 'Page',
      id: 'https://shore.example/post/1',
      name: 'Tides',
      attachment: [
        { type: 'Link', href: 'https://example.org/tides', url: null, name: null, mediaType: null, width: null, blurhash: null },
      ],
      image: { type: 'Image', url: null, name: null },
      commentsEnabled: null,
      stickied: null,
    };
    expect(postFromPage(page)).toMatchObject({
      url: 'https://example.org/tides',
      urlContentType: null,
      thumbnailUrl: null,
      bodyMd: null,
      contentHtml: '<p>hi</p>',
      language: 'en',
      locked: null,
      featuredCommunity: null,
      publishedAt: null,
      editedAt: null,
    });
    expect(postFromPage({ ...page, attachment: null })).toMatchObject({ url: null });
    // An NSFW mark says yes or no: null would read as no, and clear the mark on an update.
    expect(() => postFromPage({ ...page, sensitive: null })).toThrow(/sensitive must be boolean/);
  });

  it('reads a comment and an actor as if they were absent, and search consent as not given', () => {
    const note = { ...content, type: 'Note', id: 'https://shore.example/comment/1', inReplyTo: 'https://shore.example/post/1' };
    expect(commentFromNote({ ...note, distinguished: null })).toMatchObject({ bodyMd: null, distinguished: false, editedAt: null });
    const person = {
      type: 'Person',
      id: author,
      preferredUsername: 'pearl',
      inbox: `${author}/inbox`,
      source: 'plain',
      icon: { type: 'Image', url: null },
      published: null,
      updated: null,
      discoverable: null,
      indexable: null,
    };
    expect(actorFromWire(person)).toMatchObject({
      summaryMd: null,
      iconUrl: null,
      publishedAt: null,
      updatedAt: null,
      discoverable: false,
      indexable: false,
    });
  });
});

describe('text the database cannot store', () => {
  const nul = (text: string) => text.replace('|', '\u0000');
  const hasNul = (value: unknown) => JSON.stringify(value).includes('\\u0000');

  it('leaves NUL out of a post: title, alt text, body, content and the raw copy', () => {
    const page = {
      type: 'Page',
      id: 'https://lemmy.test/post/3',
      attributedTo: 'https://lemmy.test/u/a',
      to: ['https://lemmy.test/c/lab', PUBLIC],
      audience: 'https://lemmy.test/c/lab',
      name: nul('A|cat'),
      content: nul('<p>a|b</p>'),
      source: { content: nul('a|b'), mediaType: 'text/markdown' },
      attachment: [{ type: 'Image', url: 'https://lemmy.test/pictrs/image/cat.webp', name: nul('A cat |asleep') }],
      [nul('x|y')]: nul('z|'),
    };
    const post = postFromPage(page);
    expect(post).toMatchObject({ title: 'Acat', contentHtml: '<p>ab</p>', bodyMd: 'ab', altText: 'A cat asleep' });
    expect(post.raw).toMatchObject({ name: 'Acat' });
    expect(post.raw).not.toHaveProperty('xy');
    expect(hasNul(post)).toBe(false);
  });

  it('leaves NUL out of a comment: body, content and the raw copy', () => {
    const note = {
      type: 'Note',
      id: 'https://lemmy.test/comment/3',
      attributedTo: 'https://lemmy.test/u/a',
      to: [PUBLIC],
      inReplyTo: 'https://lemmy.test/post/3',
      content: nul('<p>a|b</p>'),
      source: { content: nul('a|b'), mediaType: 'text/markdown' },
    };
    const comment = commentFromNote(note);
    expect(comment).toMatchObject({ contentHtml: '<p>ab</p>', bodyMd: 'ab' });
    expect(hasNul(comment)).toBe(false);
  });

  it('leaves NUL out of an actor: display name, summary, posting warning and the raw copy; a picture address with one is dropped', () => {
    const group = {
      type: 'Group',
      id: 'https://lemmy.test/c/cats',
      preferredUsername: 'cats',
      inbox: 'https://lemmy.test/c/cats/inbox',
      name: nul('Ca|ts'),
      summary: nul('<p>a|b</p>'),
      source: { content: nul('a|b'), mediaType: 'text/markdown' },
      postingWarning: nul('Cats| only'),
      icon: { type: 'Image', url: nul('https://lemmy.test/a|.png') },
      image: { type: 'Image', url: 'https://lemmy.test/b.png' },
      language: [{ identifier: nul('e|n') }, { identifier: 'de' }],
    };
    const actor = actorFromWire(group);
    expect(actor).toMatchObject({
      displayName: 'Cats',
      summaryHtml: '<p>ab</p>',
      summaryMd: 'ab',
      postingWarning: 'Cats only',
      iconUrl: null,
      bannerUrl: 'https://lemmy.test/b.png',
      languages: ['de'],
    });
    expect(hasNul(actor)).toBe(false);
  });

  it('drops keys that contain NUL, at any depth, so they never take the place of another key', () => {
    const stored = jsonWithoutNul({
      summary: 'One',
      [nul('summ|ary')]: 'Two',
      object: {
        name: 'Cats',
        [nul('|name')]: 'Dogs',
        tag: [{ type: 'Hashtag', name: nul('#c|ats'), [nul('na|me')]: '#dogs' }],
      },
    });
    expect(stored).toEqual({ summary: 'One', object: { name: 'Cats', tag: [{ type: 'Hashtag', name: '#cats' }] } });
  });

  it('refuses an id, an address or an account name with one', () => {
    const person = { type: 'Person', id: 'https://lemmy.test/u/a', preferredUsername: 'a', inbox: 'https://lemmy.test/u/a/inbox' };
    expect(() => actorFromWire({ ...person, id: nul('https://lemmy.test/u/|a') })).toThrow(MappingError);
    expect(() => actorFromWire({ ...person, inbox: nul('https://lemmy.test/u/a/|inbox') })).toThrow(MappingError);
    expect(() => actorFromWire({ ...person, preferredUsername: nul('|a') })).toThrow(MappingError);
    const publicKey = { id: `${person.id}#main-key`, owner: person.id, publicKeyPem: nul('-----BEGIN PUBLIC KEY-----|') };
    expect(actorFromWire({ ...person, publicKey }).publicKey?.pem).toBe('-----BEGIN PUBLIC KEY-----');
    const note = { type: 'Note', id: 'https://lemmy.test/comment/4', attributedTo: 'https://lemmy.test/u/a', to: [PUBLIC] };
    expect(() => commentFromNote({ ...note, inReplyTo: nul('https://lemmy.test/post/|3') })).toThrow(MappingError);
  });
});

describe('caller preconditions', () => {
  it("keeps the key's owner as sent: the inbound handler, not the mapping, checks it", () => {
    const id = 'https://lemmy.test/u/a';
    const pem = '-----BEGIN PUBLIC KEY-----\nMIIB\n-----END PUBLIC KEY-----\n';
    const person = {
      type: 'Person',
      id,
      preferredUsername: 'a',
      inbox: `${id}/inbox`,
      publicKey: { id: 'https://other.test/u/b#main-key', owner: 'https://other.test/u/b', publicKeyPem: pem },
    };
    expect(actorFromWire(person).publicKey).toEqual({ keyId: 'https://other.test/u/b#main-key', ownerApId: 'https://other.test/u/b', pem });
    expect(diff(person, toWire(fromWire(person))).filter(({ path }) => path.startsWith('publicKey'))).toEqual([]);
  });
});

describe('URL schemes', () => {
  afterEach(() => vi.unstubAllEnvs());
  const person = { type: 'Person', id: 'https://x.test/u/a', preferredUsername: 'a', inbox: 'https://x.test/u/a/inbox' };
  const page = { type: 'Page', id: 'https://x.test/post/1', attributedTo: person.id, name: 'x', audience: 'https://x.test/c/lab' };
  const unsafe = ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd'];

  it('accepts only https ids, inboxes, collections, authors and audiences', () => {
    for (const value of [...unsafe, 'http://x.test/u/a']) {
      expect(() => actorFromWire({ ...person, id: value })).toThrow(/actor: id must be an https URL/);
      expect(() => actorFromWire({ ...person, inbox: value })).toThrow(/actor: inbox must be an https URL/);
      expect(() => actorFromWire({ ...person, followers: value })).toThrow(/actor: followers must be an https URL/);
      expect(() => postFromPage({ ...page, attributedTo: value })).toThrow(/Page: attributedTo must be .*an https URL/);
      expect(() => postFromPage({ ...page, audience: value })).toThrow(/Page: audience must be an https URL/);
      expect(() => fromWire({ type: 'Like', id: 'https://x.test/like/1', actor: value, object: page.id })).toThrow(MappingError);
    }
    const { audience, ...addressedByTo } = page;
    expect(postFromPage({ ...addressedByTo, to: ['as:Public', audience] }).communityApId).toBe(audience);
  });

  it('skips an address in to or cc that is not https, unless that would change the community of a post', () => {
    const { audience, ...bare } = page;
    const http = 'http://shore.example/c/harbour';
    expect(postFromPage({ ...page, to: http, cc: [http] }).communityApId).toBe(audience);
    expect(postFromPage({ ...bare, to: [PUBLIC, audience], cc: [http] }).communityApId).toBe(audience);
    expect(() => postFromPage({ ...bare, to: [PUBLIC], cc: [http] })).toThrow(/names no community/);
    expect(() => postFromPage({ ...bare, to: [http, audience] })).toThrow(/first community it names must be an https URL/);
    const envelope = { id: 'https://x.test/activity/1', actor: person.id, to: [PUBLIC], cc: [http] };
    for (const activity of [
      { type: 'Create', object: page },
      { type: 'Update', object: page },
      { type: 'Announce', object: page },
      { type: 'Delete', object: page.id },
      { type: 'Lock', object: page.id },
      { type: 'Flag', object: page.id },
      { type: 'Add', object: page.id, target: `${audience}/featured` },
      { type: 'Remove', object: page.id, target: `${audience}/featured` },
      { type: 'Block', object: person.id, target: audience },
      { type: 'Undo', object: { ...envelope, type: 'Lock', object: page.id } },
    ]) {
      // An Announce is its actor's; the others name no community, as with an empty cc.
      const communityApId = activity.type === 'Announce' ? person.id : null;
      expect(fromWire({ ...envelope, ...activity })).toMatchObject({ activity: { type: activity.type, communityApId } });
    }
  });

  it('accepts http only in local development, for a localhost or .test host', () => {
    vi.stubEnv('FEDDIT_CORE_ALLOW_HTTP_ORIGIN', '1');
    expect(actorFromWire({ ...person, id: 'http://x.test/u/a' }).apId).toBe('http://x.test/u/a');
    expect(() => actorFromWire({ ...person, id: 'http://example.org/u/a' })).toThrow(/must be an https URL/);
    expect(() => actorFromWire({ ...person, id: 'javascript:alert(1)' })).toThrow(/must be an https URL/);
  });

  it('accepts http(s) icons and banners only', () => {
    expect(actorFromWire({ ...person, icon: { type: 'Image', url: 'http://img.example/a.png' } }).iconUrl).toBe('http://img.example/a.png');
    for (const value of unsafe) {
      const pictures = { icon: { type: 'Image', url: value }, image: { type: 'Image', url: value } };
      expect(actorFromWire({ ...person, ...pictures })).toMatchObject({ iconUrl: null, bannerUrl: null });
    }
  });

  it('maps a post link that is not http(s) to no link instead of refusing the post', () => {
    const link = (href: string) => postFromPage({ ...page, attachment: [{ type: 'Link', href }] }).url;
    expect(link('http://example.org/a')).toBe('http://example.org/a');
    expect(link('https://example.org/a')).toBe('https://example.org/a');
    for (const value of [...unsafe, 'not a url']) expect(link(value)).toBeNull();
  });
});

describe('attachments', () => {
  const lab = 'https://shore.test/c/lab';
  const page = { type: 'Page', id: 'https://shore.test/post/7', attributedTo: 'https://shore.test/u/ida', name: 'Tides', audience: lab };
  const note = {
    type: 'Note',
    id: 'https://shore.test/comment/7',
    attributedTo: page.attributedTo,
    inReplyTo: page.id,
    content: '<p>Look</p>',
  };
  const photo = { type: 'Document', mediaType: 'image/jpeg', url: 'https://files.test/cat.jpg', name: 'My cat' };
  const markdown = (content: string) => ({ content, mediaType: 'text/markdown' });

  it('reads a Document of an image type as the picture of a post, and any other file as its link', () => {
    expect(postFromPage({ ...page, attachment: [photo] })).toMatchObject({
      url: photo.url,
      urlContentType: 'image/jpeg',
      altText: 'My cat',
    });
    const film = { ...photo, mediaType: 'video/mp4', url: 'https://files.test/tide.mp4' };
    expect(postFromPage({ ...page, attachment: [film] })).toMatchObject({ url: film.url, urlContentType: 'video/mp4', altText: null });
  });

  it("reads a PieFed gallery's untyped Documents by their addresses, and its Link to itself as no link", () => {
    const self = { type: 'Link', href: page.id };
    const first = { type: 'Document', url: 'https://files.test/1.PNG?size=2', name: 'One' };
    expect(postFromPage({ ...page, attachment: [self, first, { ...first, url: 'https://files.test/2.png' }] })).toMatchObject({
      url: first.url,
      urlContentType: IMAGE_TYPE,
      altText: 'One',
    });
    expect(postFromPage({ ...page, attachment: [self] }).url).toBeNull();
    expect(postFromPage({ ...page, attachment: [{ type: 'Document', url: 'https://files.test/a?name=1.png' }] }).urlContentType).toBeNull();
  });

  it('adds the attachments of a comment to its HTML, or to its Markdown when it has any, but not one already there', () => {
    const film = { type: 'Document', mediaType: 'video/mp4', url: 'https://files.test/tide.mp4?a=1&b=2' };
    const attachment = [photo, film, photo];
    expect(commentFromNote({ ...note, attachment }).contentHtml).toBe(
      '<p>Look</p><p><img src="https://files.test/cat.jpg" alt="My cat"></p>' +
        '<p><a href="https://files.test/tide.mp4?a=1&amp;b=2">https://files.test/tide.mp4?a=1&amp;b=2</a></p>',
    );
    expect(commentFromNote({ ...note, source: markdown('Look'), attachment: photo })).toMatchObject({
      bodyMd: 'Look\n\n![My cat](https://files.test/cat.jpg)',
      contentHtml: '<p>Look</p>',
    });
    const held = `<p><img src="${photo.url}"> <a href="https://files.test/tide.mp4?a=1&amp;b=2">film</a></p>`;
    expect(commentFromNote({ ...note, content: held, attachment }).contentHtml).toBe(held);
    // An empty source is no text: the HTML is what is shown.
    expect(commentFromNote({ ...note, source: markdown(''), attachment: [photo] }).contentHtml).toContain('<p>Look</p><p><img');
  });

  it('keeps at most 10 attachments, and a comment whose attachments cannot be read', () => {
    const many = Array.from({ length: 12 }, (_, n) => ({ ...photo, url: `https://files.test/${n}.jpg` }));
    expect(commentFromNote({ ...note, attachment: many }).contentHtml?.match(/<img/g)).toHaveLength(10);
    for (const attachment of [7, [null, { type: 'Image' }, { ...photo, url: 'javascript:alert(1)' }, { ...photo, url: [] }]]) {
      expect(commentFromNote({ ...note, attachment }).contentHtml).toBe('<p>Look</p>');
    }
  });

  it('links a picture instead of showing it when the Note is marked sensitive', () => {
    expect(commentFromNote({ ...note, sensitive: true, attachment: [photo] }).contentHtml).toBe(
      '<p>Look</p><p><a href="https://files.test/cat.jpg">My cat</a></p>',
    );
    expect(commentFromNote({ ...note, sensitive: false, attachment: [photo] }).contentHtml).toContain('<img');
  });

  it('lets neither the alt text nor the address of a picture break out of it', () => {
    const name = '"><b>x</b>](https://evil.test/) :: width=900\n# :tada:';
    const url = 'https://files.test/a(1).png?"><script>';
    const html = commentFromNote({ ...note, attachment: [{ ...photo, url, name }] }).contentHtml;
    expect(sanitizeRemoteHtml(html!, { baseUrl: note.id }).html).toBe(
      '<p>Look</p><p><img src="https://files.test/a(1).png?%22%3E%3Cscript%3E" ' +
        'alt="&quot;&gt;&lt;b&gt;x&lt;/b&gt;](https://evil.test/) :: width=900\n# :tada:" loading="lazy"></p>',
    );
    const { bodyMd } = commentFromNote({ ...note, source: markdown('Look'), attachment: [{ ...photo, url, name }] });
    const shown = renderMarkdown(bodyMd!, { baseOrigin: 'https://feddit.test' }).html;
    expect(shown.match(/<\w+/g)).toEqual(['<p', '<p', '<img']);
    expect(shown).toContain('src="https://files.test/a(1).png?%22%3E%3Cscript%3E"');
    expect(shown).toContain('](https://evil.test/) :: width=900 # :tada:"');
    const odd = commentFromNote({ ...note, source: markdown('Look'), attachment: [{ ...photo, url: 'https://files.test/a.png?b=\\' }] });
    expect(renderMarkdown(odd.bodyMd!, { baseOrigin: 'https://feddit.test' }).html).toContain('src="https://files.test/a.png?b=');
  });
});

describe('shapes other servers send', () => {
  const page = {
    type: 'Page',
    id: 'https://mbin.test/m/lab/t/1',
    attributedTo: 'https://mbin.test/u/ann',
    name: 'A link',
    to: [PUBLIC, 'https://mbin.test/m/lab'],
  };

  it('reads the language of an Mbin post without text, whose contentMap holds a null', () => {
    expect(postFromPage({ ...page, content: null, contentMap: { en: null } })).toMatchObject({ language: 'en', contentHtml: null });
  });

  it('leaves a number out of the addresses (NodeBB), unless that would choose the community of a post', () => {
    const lab = 'https://mbin.test/m/lab';
    expect(postFromPage({ ...page, cc: [5, null] }).communityApId).toBe(lab);
    expect(() => postFromPage({ ...page, to: [PUBLIC, 5, lab] })).toThrow(/first community it names must be an https URL/);
    expect(() => postFromPage({ ...page, to: [PUBLIC, 5] })).toThrow(/names no community/);
    // An embedded object may be the community, so it is not left out.
    expect(() => postFromPage({ ...page, to: [PUBLIC, { id: 'https://mbin.test/m/other' }, lab] })).toThrow(MappingError);
    expect(() => postFromPage({ ...page, audience: 5 })).toThrow(/audience/);
  });

  const channel = {
    type: 'Group',
    id: 'https://tube.test/video-channels/tides',
    preferredUsername: 'tides',
    inbox: 'https://tube.test/video-channels/tides/inbox',
  };

  it('takes the largest picture of a list, the first when no size is given', () => {
    const icon = [
      { type: 'Image', url: 'https://tube.test/48.png', width: 48, height: 48 },
      { type: 'Image', url: 'data:image/png;base64,AAAA', width: 9000 },
      { type: 'Image', url: 'https://tube.test/600.png', height: 600 },
      'https://tube.test/not-an-object.png',
    ];
    const image = [{ url: 'https://tube.test/a.png' }, { url: 'https://tube.test/b.png' }];
    expect(actorFromWire({ ...channel, icon, image })).toMatchObject({
      iconUrl: 'https://tube.test/600.png',
      bannerUrl: 'https://tube.test/a.png',
    });
    expect(actorFromWire({ ...channel, icon: [], image: 7 })).toMatchObject({ iconUrl: null, bannerUrl: null });
  });

  it("does not take a PeerTube channel's owner for its moderators, nor refuse an embedded featured collection", () => {
    const attributedTo = ['https://tube.test/accounts/ida'];
    expect(actorFromWire({ ...channel, attributedTo }).moderatorsUrl).toBeNull();
    const moderators = `${channel.id}/moderators`;
    expect(actorFromWire({ ...channel, attributedTo, moderators }).moderatorsUrl).toBe(moderators);
    const featured = { type: 'OrderedCollection', id: `${channel.id}/featured`, orderedItems: [] };
    expect(actorFromWire({ ...channel, featured }).featuredUrl).toBe(featured.id);
    expect(actorFromWire({ ...channel, featured: { type: 'OrderedCollection' } }).featuredUrl).toBeNull();
  });
});
