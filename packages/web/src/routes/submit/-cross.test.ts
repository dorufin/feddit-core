import type { PostView } from '@feddit-core/schema/views';
import { expect, test } from 'vitest';
import { crossPosted } from './-cross.ts';

const from = (source: string) => `Cross-posted from ${source}`;
const tide = { kind: 'Group', name: 'tidepools', displayName: 'Tidepools', local: false, handle: 'tidepools@shore.example' };
const view = (over: Record<string, unknown> = {}) =>
  ({
    apId: 'https://shore.example/post/7',
    permalink: 'https://feddit.test/post/1',
    title: 'The clock',
    url: 'https://news.example/clock',
    author: { local: false },
    community: tide,
    sensitive: false,
    nsfl: false,
    ...over,
  }) as unknown as PostView;

test('the title, the link and the text as a quote, under where it is from', () => {
  expect(crossPosted({ view: view(), altText: null }, { kind: 'markdown', source: 'One.\n\n- two\n' }, from)).toEqual({
    community: null,
    type: 'link',
    title: 'The clock',
    url: 'https://news.example/clock',
    body: 'Cross-posted from [Tidepools (shore.example)](https://shore.example/post/7)\n\n> One.\n>\n> - two',
    alt: '',
    nsfw: false,
  });
});

test('a post made here leads to its page here; a text post has no link; NSFW stays', () => {
  const local = view({ url: null, author: { local: true }, community: { ...tide, local: true, handle: 'tidepools' }, nsfl: true });
  expect(crossPosted({ view: local, altText: null }, null, from)).toMatchObject({
    type: 'text',
    url: '',
    body: 'Cross-posted from [Tidepools](https://feddit.test/post/1)',
    nsfw: true,
  });
});

test("another server's HTML becomes its words", () => {
  const html = '<p>Fish &amp; <b>chips</b><br />at &lt;noon&gt;</p>\n<ul>\n<li>one</li>\n</ul><p>Bye</p>';
  expect(crossPosted({ view: view(), altText: null }, { kind: 'html', html, baseUrl: 'https://shore.example/' }, from).body).toBe(
    'Cross-posted from [Tidepools (shore.example)](https://shore.example/post/7)\n\n> Fish & chips\n> at <noon>\n>\n> one\n>\n> Bye',
  );
});

test('a name or an address cannot break out of its link, and what is too long for a post is cut', () => {
  const odd = view({
    apId: 'https://shore.example/p(7)',
    title: 'x'.repeat(300),
    community: { ...tide, displayName: 'a](https://evil.example) *b*' },
  });
  const kept = crossPosted({ view: odd, altText: null }, { kind: 'markdown', source: 'y'.repeat(60_000) }, from);
  expect(kept.body.split('\n')[0]).toBe(
    'Cross-posted from [a\\](https://evil.example) \\*b\\* (shore.example)](https://shore.example/p%287%29)',
  );
  expect(kept.body).toHaveLength(50_000);
  expect(kept.title).toHaveLength(200);
});

test('no line break ends the quote, a lone carriage return neither', () => {
  const { body } = crossPosted({ view: view(), altText: null }, { kind: 'markdown', source: 'one\r\ntwo\rthree\nfour' }, from);
  expect(body.split('\n\n')[1]).toBe('> one\n> two\n> three\n> four');
  expect(body).not.toContain('\r');
});

test('a picture keeps its alt text; a link has none to keep', () => {
  const picture = view({ url: 'https://news.example/a.png', urlContentType: 'image/png' });
  expect(crossPosted({ view: picture, altText: 'A clock' }, null, from)).toMatchObject({ type: 'link', alt: 'A clock' });
  expect(crossPosted({ view: view({ urlContentType: 'text/html' }), altText: 'A clock' }, null, from).alt).toBe('');
});
