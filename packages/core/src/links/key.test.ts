import { expect, test } from 'vitest';
import { linkKey, plainLink } from './key.ts';

const origin = 'https://feddit.test';

test.each([
  ['http and https', 'http://example.com/a', 'https://example.com/a'],
  ['the host in any case, with and without www.', 'https://WWW.Example.com/a', 'https://example.com/a'],
  ['the default port of either scheme', 'http://example.com:80/a', 'https://example.com:443/a'],
  ['a trailing slash', 'https://example.com/a/', 'https://example.com/a'],
  ['the front page', 'https://example.com', 'https://example.com/'],
  ['a slash before the query', 'https://example.com/a/?b=1', 'https://example.com/a?b=1'],
  ['a fragment', 'https://example.com/a#part-2', 'https://example.com/a'],
  ['a text to find', 'https://example.com/a#:~:text=some%20words', 'https://example.com/a'],
  ['a text to find after an anchor', 'https://example.com/a#part-2:~:text=a=b', 'https://example.com/a'],
  ['tracking in the fragment', 'https://example.com/a#utm_source=x', 'https://example.com/a'],
  ['tracking parameters', 'https://example.com/a?utm_source=x&id=7&fbclid=y&UTM_Medium=z&gclid=q', 'https://example.com/a?id=7'],
  ['a query of tracking alone', 'https://example.com/a?utm_source=x', 'https://example.com/a'],
  ['an empty query', 'https://example.com/a?', 'https://example.com/a'],
  ["a video site's share tag", 'https://youtu.be/abc?si=xyz', 'https://youtu.be/abc'],
])('the same link: %s', (_, one, other) => {
  expect(plainLink(one)).toBe(plainLink(other));
  expect(linkKey(one, origin)).toBe(linkKey(other, origin));
});

test.each([
  ['another path case', 'https://example.com/A', 'https://example.com/a'],
  ['another port', 'https://example.com:8443/a', 'https://example.com/a'],
  ['another subdomain', 'https://news.example.com/a', 'https://example.com/a'],
  ['another query', 'https://example.com/a?id=7', 'https://example.com/a?id=8'],
  ['the query in another order', 'https://example.com/a?b=1&c=2', 'https://example.com/a?c=2&b=1'],
  ['a page in the fragment', 'https://example.com/#/a', 'https://example.com/#/b'],
  ['a hashbang page', 'https://example.com/#!a', 'https://example.com/'],
  ['a place on a map', 'https://www.openstreetmap.org/#map=12/51.5/-0.1', 'https://www.openstreetmap.org/#map=12/48.8/2.3'],
  ['a playground’s code', 'https://www.typescriptlang.org/play/#code/abc', 'https://www.typescriptlang.org/play/#code/abd'],
  ['a drawing', 'https://excalidraw.com/#json=abc,key', 'https://excalidraw.com/'],
  ['a diagram', 'https://mermaid.live/edit#pako:abc', 'https://mermaid.live/edit#pako:abd'],
  ['si where it is not a share tag', 'https://example.com/a?si=1', 'https://example.com/a'],
])('another link: %s', (_, one, other) => {
  expect(linkKey(one, origin)).not.toBe(linkKey(other, origin));
});

test('the rest of the query stays as it was sent', () => {
  expect(plainLink('https://example.com/a?q=a%20b+c&&utm_id=1&flag&x=%zz')).toBe('example.com/a?q=a%20b+c&flag&x=%zz');
});

test('no key: no address, not http, too long, or a picture uploaded here', () => {
  for (const address of [null, 'ftp://example.com/a', 'mailto:a@example.com', 'not a link', `https://example.com/${'a'.repeat(2000)}`])
    expect(linkKey(address, origin)).toBeNull();
  expect(linkKey('https://feddit.test/media/0190', origin)).toBeNull();
  // A picture elsewhere is a link like any other, and so is a page of this site.
  expect(linkKey('https://other.test/media/0190', origin)).not.toBeNull();
  expect(linkKey('https://feddit.test/post/0190', origin)).not.toBeNull();
});

test('the key is a uuid, 16 bytes in the database', () => {
  expect(linkKey('https://example.com/a', origin)).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
});
