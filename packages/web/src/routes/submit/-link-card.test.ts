import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { expect, test } from 'vitest';
import { readLinkCard, type CardDeps } from './-link-card.ts';

const principal: ActingPrincipal = { kind: 'local', actorId: '0192f5a0-1234-7abc-8def-0123456789aa', siteRole: 'user' };
const who = { principal, ip: '203.0.113.7' };
const url = 'https://news.test/story';
const page = {
  ok: true as const,
  title: 'The story',
  description: null,
  urlContentType: 'text/html',
  thumbnailUrl: 'https://news.test/a.jpg',
};

/** The calls it makes, and a picture address that shows it went through the proxy. */
function fakes(over: Partial<CardDeps> = {}) {
  const calls: string[] = [];
  const deps: CardDeps = {
    throttle: async (_principal, ip) => (calls.push(`count ${ip}`), true),
    preview: async (_principal, asked) => (calls.push(`fetch ${asked}`), page),
    image: (address) => (address ? `/media/proxy/${address}` : null),
    ...over,
  };
  return { deps, calls };
}

test('the card is the page’s title and its picture through the proxy, counted once and read once', async () => {
  const { deps, calls } = fakes();
  expect(await readLinkCard(who, url, deps)).toEqual({ title: 'The story', picture: '/media/proxy/https://news.test/a.jpg' });
  expect(calls).toEqual(['count 203.0.113.7', `fetch ${url}`]);
});

test('a link straight to a picture shows that picture', async () => {
  const { deps } = fakes({ preview: async () => ({ ...page, title: null, urlContentType: 'image/png', thumbnailUrl: null }) });
  expect(await readLinkCard(who, url, deps)).toEqual({ title: null, picture: `/media/proxy/${url}` });
});

test('over the limit nothing is fetched; previews off, an account that may not, or a page without either leave the address alone', async () => {
  const nothing = { title: null, picture: null };
  const over = fakes({ throttle: async () => false });
  expect(await readLinkCard(who, url, over.deps)).toEqual(nothing);
  expect(over.calls).toEqual([]);
  for (const reason of ['site.disabled', 'auth.email_unverified'] as const)
    expect(await readLinkCard(who, url, fakes({ preview: async () => ({ ok: false, reason }) }).deps)).toEqual(nothing);
  const silent = fakes({ preview: async () => ({ ...page, title: null, thumbnailUrl: null }) });
  expect(await readLinkCard(who, url, silent.deps)).toEqual(nothing);
});
