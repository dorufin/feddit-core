import { expect, test } from 'vitest';
import { shownImages } from './data.ts';

test("the shell's data has the site's pictures only while one is set", () => {
  expect(shownImages({ logo: null, logo_dark: null, favicon: null })).toEqual({});
  const hash = 'ab'.repeat(32);
  expect(shownImages({ logo: null, logo_dark: { hash, type: 'image/png', width: 120, height: 30 }, favicon: null })).toEqual({
    siteImages: { logo: null, logoDark: { src: `/media/site/${hash}`, width: 120, height: 30 }, favicon: null },
  });
});
