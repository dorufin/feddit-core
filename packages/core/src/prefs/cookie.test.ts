import { afterEach, expect, test, vi } from 'vitest';
import { defaultPrefs, parsePrefs, Prefs, prefsSetCookie } from './cookie.ts';

afterEach(() => vi.unstubAllEnvs());

test('a missing cookie reads as the defaults', () => {
  expect(parsePrefs(undefined)).toEqual(defaultPrefs);
  expect(parsePrefs('a=1; b=2')).toEqual(defaultPrefs);
});

test('a stored choice survives the round trip through Set-Cookie', () => {
  const stored = prefsSetCookie({ density: 'compact', scheme: 'black', starred: 'mine' }, { secure: true });
  const [pair, ...attributes] = stored.split('; ');
  expect(attributes).toEqual(expect.arrayContaining(['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']));
  expect(parsePrefs(`theme=x; ${pair}; other=y`)).toEqual({ density: 'compact', scheme: 'black', starred: 'mine' });
});

test('an invalid field falls back alone, whatever else is in the cookie', () => {
  expect(parsePrefs('feddit_core_prefs=density=card&scheme=neon')).toEqual(defaultPrefs);
  // Also the whole cookie of before there was an order of the starred communities.
  expect(parsePrefs('feddit_core_prefs=density=%00&scheme=dark')).toEqual({ density: 'card', scheme: 'dark', starred: 'az' });
  expect(parsePrefs('feddit_core_prefs=density=card&density=compact&scheme=light').density).toBe('card');
  expect(parsePrefs('feddit_core_prefs=')).toEqual(defaultPrefs);
});

test('a stored Classic reads as Compact, the one view it became', () => {
  expect(parsePrefs('feddit_core_prefs=density=classic&scheme=dark')).toEqual({ density: 'compact', scheme: 'dark', starred: 'az' });
  expect(Prefs({ density: 'classic', scheme: 'light' })).toEqual({ density: 'compact', scheme: 'light', starred: 'az' });
});

test('Secure is left off only when asked', () => {
  expect(prefsSetCookie(defaultPrefs, { secure: false })).not.toContain('Secure');
});

test('COOKIE_PREFIX names the cookie', () => {
  vi.stubEnv('COOKIE_PREFIX', 'example-site');
  expect(prefsSetCookie(defaultPrefs, { secure: true })).toMatch(/^example_site_prefs=density=card&scheme=system&starred=az; /);
  expect(parsePrefs('example_site_prefs=density=card&scheme=dark; feddit_core_prefs=density=compact')).toEqual({
    density: 'card',
    scheme: 'dark',
    starred: 'az',
  });
});
