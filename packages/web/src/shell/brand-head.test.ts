import { expect, test } from 'vitest';
import { brandPack } from '@feddit-core/ui/brand/packs.ts';
import { brandLinks, brandMeta, servedBrandPack } from './brand-head.ts';

const rels = (links: { rel: string }[]) => links.map(({ rel }) => rel);

test("no pack adds no sheet and no theme colour, only Feddit's icons", () => {
  expect(rels(brandLinks('', null))).toEqual(['icon', 'icon', 'apple-touch-icon']);
  expect(brandMeta('', 'system')).toEqual([]);
});

test("a pack links its compiled theme, then its sheet, and its icons, and gives the scheme's theme colour or both by media query", () => {
  const links = brandLinks('feddit', null);
  expect(rels(links)).toEqual(['stylesheet', 'stylesheet', 'icon', 'icon', 'apple-touch-icon']);
  // The files' addresses are Vite's to give (e2e/shell/brand.serial.spec.ts loads them).
  expect(links.slice(0, 2)).toMatchObject([{ id: 'pb-brand-theme-css' }, { id: 'pb-brand-css' }]);
  expect(links.slice(2)).toEqual(brandLinks('', null));
  expect(brandMeta('feddit', 'light')).toEqual([{ name: 'theme-color', content: '#f9fafc' }]);
  expect(brandMeta('feddit', 'black')).toEqual([{ name: 'theme-color', content: '#242a2f' }]);
  expect(brandMeta('feddit', 'system').map(({ media }) => media)).toEqual([
    '(prefers-color-scheme: light)',
    '(prefers-color-scheme: dark)',
  ]);
});

test("the site's own favicon is its one icon and its one touch icon, with a pack or without", () => {
  const icons = [
    { rel: 'icon', href: '/media/site/ab', type: 'image/png', sizes: '256x256' },
    { rel: 'apple-touch-icon', href: '/media/site/ab' },
  ];
  const favicon = { src: '/media/site/ab', width: 256, height: 256 };
  expect(brandLinks('', favicon)).toEqual(icons);
  expect(brandLinks('feddit', favicon).slice(2)).toEqual(icons);
});

test("the shell's pack is the pack with its mark's shadow file served, Feddit's where the site has none", () => {
  const { mark, ...rest } = servedBrandPack('feddit');
  const { mark: plain, ...pack } = brandPack('feddit');
  expect(rest).toEqual(pack);
  expect(mark).toEqual({ ...plain, shadow: expect.stringMatching(/mark-shadow.*\.svg/) });
  expect(servedBrandPack('')).toEqual(servedBrandPack('feddit'));
});
