import { expect, test } from 'vitest';
import { browserNames, siteNames } from './site-names.ts';

test('both settings default to feddit-core, unset or empty', () => {
  const defaults = { authKeyLabel: 'feddit-core', cookiePrefix: 'feddit-core' };
  expect(siteNames({})).toEqual(defaults);
  expect(siteNames({ AUTH_KEY_LABEL: '', COOKIE_PREFIX: '' })).toEqual(defaults);
  expect(siteNames({ AUTH_KEY_LABEL: 'example-site', COOKIE_PREFIX: 'example' })).toEqual({
    authKeyLabel: 'example-site',
    cookiePrefix: 'example',
  });
});

test('a value other than lowercase words joined by single hyphens is refused, by name and never by value', () => {
  for (const value of [
    'Example',
    'example site',
    'example:site',
    'example_site',
    '-example',
    'example-',
    'example--site',
    'a'.repeat(65),
  ]) {
    expect(() => siteNames({ COOKIE_PREFIX: value })).toThrow(/^invalid COOKIE_PREFIX: /);
    expect(() => siteNames({ AUTH_KEY_LABEL: value })).toThrow(/^invalid AUTH_KEY_LABEL: /);
    expect(() => siteNames({ AUTH_KEY_LABEL: value })).not.toThrow(value);
  }
  expect(() => siteNames({ AUTH_KEY_LABEL: 'a b', COOKIE_PREFIX: 'C' })).toThrow(/^invalid AUTH_KEY_LABEL and COOKIE_PREFIX: /);
  expect(siteNames({ COOKIE_PREFIX: 'a'.repeat(64) }).cookiePrefix).toHaveLength(64);
});

test('the default prefix keeps every cookie and storage name as it is', () => {
  const names = browserNames('feddit-core');
  expect({ ...names, own: names.own('email_challenge') }).toEqual({
    authPrefix: 'feddit-core',
    session: 'feddit-core.session_token',
    own: 'feddit-core.email_challenge',
    ageGate: 'feddit-core.age_gate',
    prefs: 'feddit_core_prefs',
    nsfwAlways: 'feddit_core_nsfw',
    nsfwOnce: 'feddit_core_nsfw_once',
    side: 'feddit_core_side',
    banner: 'feddit_core_banner',
    directoryView: 'feddit_core_dir_view',
    addSeen: 'feddit_core_add_seen',
    sideSections: 'feddit_core_side_closed',
    draft: 'feddit-core.draft:',
    unscopedDraft: 'feddit-core.draft.',
    feedPlaces: 'feddit-core.feed-places',
  });
});

test('a custom prefix names them all, the display cookies with underscores for its hyphens', () => {
  const names = browserNames('example-site');
  expect([names.session, names.own('google_state'), names.ageGate, names.draft, names.feedPlaces]).toEqual([
    'example-site.session_token',
    'example-site.google_state',
    'example-site.age_gate',
    'example-site.draft:',
    'example-site.feed-places',
  ]);
  expect([
    names.prefs,
    names.nsfwAlways,
    names.nsfwOnce,
    names.side,
    names.banner,
    names.directoryView,
    names.addSeen,
    names.sideSections,
  ]).toEqual([
    'example_site_prefs',
    'example_site_nsfw',
    'example_site_nsfw_once',
    'example_site_side',
    'example_site_banner',
    'example_site_dir_view',
    'example_site_add_seen',
    'example_site_side_closed',
  ]);
  expect(browserNames('example').prefs).toBe('example_prefs');
});
