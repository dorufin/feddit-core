import { expect, test } from 'vitest';
import { createPostHref } from './paths.ts';

test('Create post starts in the community whose page it is pressed on, and any other address is no reason to fail', () => {
  expect(createPostHref('/c/news')).toBe('/submit?community=news');
  expect(createPostHref('/c/news@far.test/mods')).toBe('/submit?community=news%40far.test');
  for (const path of ['/', '/c/new', '/post/1', '/c/%zz']) expect(createPostHref(path)).toBe('/submit');
});
