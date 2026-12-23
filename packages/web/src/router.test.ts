import { expect, test } from 'vitest';
import { getRouter } from './router.tsx';

// The router's inline scroll script would take a page the browser has opened at a field back to the top.
test.each([
  ['/admin/settings', '', true],
  ['/admin/settings', '?saved=save', true],
  ['/admin/settings', '?error=settings.invalid&field=posting.wait_minutes', false],
])('whether the server prints the scroll script for %s%s: %s', (pathname, search, printed) => {
  const { options, parseLocation } = getRouter();
  const { scrollRestoration } = options;
  if (typeof scrollRestoration !== 'function') throw new Error('scrollRestoration is not a function');
  const location = parseLocation({ href: pathname + search, pathname, search, hash: '', state: { __TSR_index: 0 } });
  expect(scrollRestoration({ location })).toBe(printed);
});
