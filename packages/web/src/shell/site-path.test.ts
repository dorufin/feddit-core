import { expect, test } from 'vitest';
import { isSitePath } from './site-path.ts';

test('a path that by itself is another site’s address is not a page of this one, however it is spelled', () => {
  const here = 'https://feddit.test/events';
  for (const address of [
    'https://feddit.test//evil.example/login',
    'https://feddit.test///evil.example',
    'https://feddit.test/\\evil.example',
    'https://feddit.test\\\\evil.example',
    '/.//evil.example',
    '/a/..//evil.example',
    '/%2e//evil.example',
    '/%2Fevil.example',
    '/%5Cevil.example',
    '/%5cevil.example',
    '/%09/evil.example',
    '/%zz',
  ]) {
    const url = new URL(address, here);
    expect(url.origin, address).toBe('https://feddit.test');
    expect(isSitePath(url.pathname), address).toBe(false);
  }
  for (const address of ['/', '/c/tidepools@lemmy.test?to=//x', '/a//b', '/caf%C3%A9', '/post/1#//x'])
    expect(isSitePath(new URL(address, here).pathname), address).toBe(true);
});
