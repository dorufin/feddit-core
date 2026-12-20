import { afterEach, expect, test, vi } from 'vitest';
import plugin, { checkSiteNames } from './site-names-plugin.ts';

// Nitro's definePlugin returns the plugin as given; the real module needs Nitro's build-time imports.
vi.mock('nitro', () => ({ definePlugin: <T>(definition: T) => definition }));

afterEach(() => vi.unstubAllEnvs());

test('startup refuses a COOKIE_PREFIX or AUTH_KEY_LABEL it cannot use, before the server listens', () => {
  expect(plugin).toBe(checkSiteNames);
  vi.stubEnv('COOKIE_PREFIX', 'Not A Prefix');
  expect(checkSiteNames).toThrow(/COOKIE_PREFIX/);
  vi.stubEnv('COOKIE_PREFIX', '');
  vi.stubEnv('AUTH_KEY_LABEL', 'label:with:colons');
  expect(checkSiteNames).toThrow(/AUTH_KEY_LABEL/);
  vi.stubEnv('AUTH_KEY_LABEL', 'example-site');
  expect(checkSiteNames).not.toThrow();
});
