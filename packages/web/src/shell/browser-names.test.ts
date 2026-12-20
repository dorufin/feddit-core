import { afterEach, expect, test, vi } from 'vitest';
import { adoptCookiePrefix, pageNames } from './browser-names.ts';
import { parseSideCookie } from './side-state.ts';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  adoptCookiePrefix('feddit-core');
});

test('the server names them from COOKIE_PREFIX', () => {
  expect(pageNames().side).toBe('feddit_core_side');
  vi.stubEnv('COOKIE_PREFIX', 'example-site');
  expect(parseSideCookie('feddit_core_side=rail; example_site_side=open')).toBe('open');
});

test('the page names them from the prefix the root loader sent, never from its own environment', () => {
  vi.stubGlobal('window', {});
  vi.stubEnv('COOKIE_PREFIX', 'other');
  expect(pageNames().banner).toBe('feddit_core_banner');
  adoptCookiePrefix('example-site');
  expect([pageNames().banner, pageNames().draft]).toEqual(['example_site_banner', 'example-site.draft:']);
});
