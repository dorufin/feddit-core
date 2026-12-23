import { expect, test, type Locator, type Page } from '@playwright/test';
import { closePools } from '../../packages/core/src/db/pools.ts';
import { readSetting } from '../../packages/core/src/settings/read.ts';
import { seedSetting } from '../../packages/core/src/testing/seed-a.ts';
import type { SiteBrand } from '../../packages/schema/src/site-settings.ts';
import { expectAccessible, expectAccessibleOnPhone } from '../auth/support.ts';
import { prefsCookie } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { siteName } from '../support/site-name.ts';
import { png, setSitePictures } from '../support/site-pictures.ts';

// The site's brand: with no pack (site.brand, packages/ui/src/brand) Mux UI's own theme and Feddit's logo and icons;
// with the feddit pack, its theme and theme colour too; and the site's own logo, dark logo and favicon in their place.
// It saves site settings every page reads, so it is a serial spec, and it puts them back after.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database to set site.brand (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 1280, height: 800 } });

let saved: { brand: SiteBrand; name: string } | undefined;
const brand = async (pack: SiteBrand, name: string) => {
  await seedSetting('site.brand', pack);
  await seedSetting('site.name', name);
};
test.beforeAll(async () => {
  saved = { brand: await readSetting('site.brand'), name: await readSetting('site.name') };
  await setSitePictures({});
});
test.afterAll(async () => {
  await setSitePictures({});
  if (saved) await brand(saved.brand, saved.name);
  await closePools();
});

/** The head's icon links. */
const icons = (page: Page) =>
  page
    .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
    .evaluateAll((nodes) => nodes.map((node) => ({ rel: node.getAttribute('rel')!, href: node.getAttribute('href')! })));

/** The wordmark face's load states (one per @font-face of that family), once the page's fonts have settled. */
const wordmarkFaces = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((face) => face.family.replace(/"/g, '') === 'Feddit Wordmark').map((face) => face.status);
  });

test("with no pack and no pictures the brand is Feddit's mark beside the site's name, with Feddit's icons and no pack sheet or theme colour", async ({
  page,
}) => {
  await brand('', 'Brand Test');
  await gotoHydrated(page, '/');
  const home = page.locator('.pb-brand');
  await expect(home).toHaveText('Brand Test');
  await expect(home).toHaveAccessibleName('Brand Test');
  await expect(home.locator('.pb-brand-lockup__mark')).toBeVisible();
  expect(await wordmarkFaces(page)).toEqual(['unloaded']);
  await expect(page.locator('link#pb-brand-theme-css, link#pb-brand-css, meta[name="theme-color"]')).toHaveCount(0);
  expect((await icons(page)).map(({ rel }) => rel)).toEqual(['icon', 'icon', 'apple-touch-icon']);
  expect(await siteName(page)).toBe('Brand Test');
  // A name that holds the wordmark shows it, in its own face, as under the pack.
  await brand('', 'Brand Feddit');
  await gotoHydrated(page, '/');
  await expect(home.locator('.pb-brand-lockup__wordmark')).toHaveCSS('font-family', /^"Feddit Wordmark",/);
  expect(await wordmarkFaces(page)).toEqual(['loaded']);
  await expect(home).toHaveAccessibleName('Brand Feddit');
});

test("site.brand names the pack's Mux-compiled theme on <html> and links its sheet first; with no pack, neither", async ({ page }) => {
  const themeLinks = () => page.locator('link[rel="stylesheet"][id^="pb-brand-"]').evaluateAll((nodes) => nodes.map((node) => node.id));
  await brand('feddit', 'Feddit');
  await gotoHydrated(page, '/');
  await expect(page.locator('html')).toHaveAttribute('data-muxui-theme', 'feddit');
  expect(await themeLinks()).toEqual(['pb-brand-theme-css', 'pb-brand-css']);
  // The theme paints: the raised surface is Mux's tint of the pack's own neutral step, not the default theme's tint.
  // Since Mux UI c22 both are translucent tints (`color-mix` into transparent), so they differ in what they mix.
  const raised = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--muxui-semantic-surface-raised').trim());
  const packRaised = await raised();
  expect(packRaised).toMatch(/^color-mix\(/);
  await brand('', 'Brand Test');
  await gotoHydrated(page, '/');
  await expect(page.locator('html')).not.toHaveAttribute('data-muxui-theme');
  expect(await themeLinks()).toEqual([]);
  expect(await raised()).not.toBe(packRaised);
});

test("the feddit pack: the mark with its shadow and the lowercase wordmark in the pack's face, the link named by the site name", async ({
  page,
  request,
}) => {
  await brand('feddit', 'Feddit');
  await gotoHydrated(page, '/');
  const home = page.getByRole('link', { name: 'Feddit', exact: true });
  await expect(home).toHaveClass(/pb-brand\b/);
  await expect(home.locator('svg')).toBeVisible();
  // The mark's shadow is a served file drawn over the whole mark, not paths in the page.
  const shadow = home.locator('svg > image');
  const href = (await shadow.getAttribute('href'))!;
  const shadowResponse = await request.get(href, { headers: { accept: 'image/*' } });
  expect(shadowResponse.status(), href).toBe(200);
  expect(shadowResponse.headers()['content-type'], href).toMatch(/image\/svg\+xml/);
  const [markBox, shadowBox] = [await home.locator('svg').boundingBox(), await shadow.boundingBox()];
  expect(shadowBox!.width).toBeCloseTo(markBox!.width, 0);
  expect(shadowBox!.height).toBeCloseTo(markBox!.height, 0);
  const wordmark = home.locator('.pb-brand-lockup__wordmark');
  await expect(wordmark).toHaveText('feddit');
  const face = await wordmark.evaluate((element) => {
    const style = getComputedStyle(element);
    return { family: style.fontFamily, weight: style.fontWeight, transform: style.textTransform };
  });
  expect(face).toMatchObject({ family: expect.stringMatching(/^"Feddit Wordmark",/), weight: '700', transform: 'lowercase' });
  expect(await wordmarkFaces(page)).toEqual(['loaded']);
  expect(await siteName(page)).toBe('Feddit');
  await expect(page).toHaveTitle(/· Feddit$/);
  // The pack's tokens reach the page: its brand blue, its doubled radii and medium labels.
  const tokens = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const token = (name: string) => root.getPropertyValue(name).trim();
    return {
      brand: token('--muxui-reference-color-brand-60'),
      radius: token('--muxui-reference-dimension-radius-m'),
      label: token('--muxui-semantic-typography-strong-font-weight'),
    };
  });
  expect(tokens).toEqual({ brand: '#007ba7', radius: '1rem', label: '500' });
  await expectAccessible(page);
});

test('the head links the pack sheets and its icons, all served, and a theme colour per scheme', async ({
  page,
  request,
  context,
  baseURL,
}) => {
  await brand('feddit', 'Feddit');
  await gotoHydrated(page, '/');
  const links = await page
    .locator('link#pb-brand-theme-css, link#pb-brand-css, link[rel="icon"], link[rel="apple-touch-icon"]')
    .evaluateAll((nodes) => nodes.map((node) => ({ rel: node.getAttribute('rel')!, href: node.getAttribute('href')! })));
  expect(links.map(({ rel }) => rel)).toEqual(['stylesheet', 'stylesheet', 'icon', 'icon', 'apple-touch-icon']);
  const types = { stylesheet: /text\/css/, icon: /image\/(svg\+xml|png)/, 'apple-touch-icon': /image\/png/ } as const;
  for (const { rel, href } of links) {
    const response = await request.get(href, { headers: { accept: rel === 'stylesheet' ? 'text/css' : 'image/*' } });
    expect(response.status(), href).toBe(200);
    expect(response.headers()['content-type'], href).toMatch(types[rel as keyof typeof types]);
  }
  // The system's scheme: both colours by media query; a chosen scheme: its own.
  const colours = () => page.locator('meta[name="theme-color"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('content')));
  expect(await colours()).toEqual(['#f9fafc', '#242a2f']);
  await context.addCookies([{ ...prefsCookie('card', 'dark'), url: baseURL }]);
  await gotoHydrated(page, '/');
  expect(await colours()).toEqual(['#242a2f']);
});

test('on a phone the bar shows the mark alone, named by the site name, and the wordmark face is not fetched', async ({ browser }) => {
  await brand('feddit', 'Feddit');
  const page = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  try {
    await gotoHydrated(page, '/');
    const bar = page.locator('.pb-bar-brand');
    await expect(bar).toBeVisible();
    await expect(bar).toHaveAccessibleName('Feddit');
    await expect(bar.locator('svg')).toBeVisible();
    await expect(bar).toHaveText('');
    expect(await wordmarkFaces(page)).toEqual(['unloaded']);
    await expectAccessibleOnPhone(page);
  } finally {
    await page.context().close();
  }
});

test("a site name without the wordmark shows beside the mark instead, so the link's name holds what it shows", async ({ page }) => {
  await brand('feddit', 'Acme Commons');
  await gotoHydrated(page, '/');
  const home = page.locator('.pb-brand');
  await expect(home).toHaveAccessibleName('Acme Commons');
  await expect(home).toHaveText('Acme Commons');
  await expect(home.locator('svg')).toBeVisible();
  await expect(home.locator('.pb-brand-lockup__wordmark')).toHaveCount(0);
  await expectAccessible(page);
});

test('in dark, the pack keeps the brand and the page accessible', async ({ page, context, baseURL }) => {
  await brand('feddit', 'Feddit');
  await context.addCookies([{ ...prefsCookie('card', 'dark'), url: baseURL }]);
  await gotoHydrated(page, '/');
  await expect(page.locator('html')).toHaveAttribute('data-muxui-color-scheme', 'dark');
  await expect(page.getByRole('link', { name: 'Feddit', exact: true }).locator('.pb-brand-lockup__wordmark')).toHaveText('feddit');
  await expectAccessible(page);
});

const pictures = {
  logo: png(400, 64, [18, 48, 61]),
  dark: png(300, 80, [238, 246, 247]),
  favicon: png(256, 256, [23, 105, 125]),
};
/** Each of the site's pictures the page asks for, in order. */
const fetched = (page: Page) => {
  const paths: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/media/site/')) paths.push(pathname);
  });
  return paths;
};
/** The address and shown size of the one picture `link` shows, once it has loaded. */
const shownPicture = async (link: Locator) => {
  const picture = link.locator('img:visible');
  await expect(picture).toHaveCount(1);
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const box = (await picture.boundingBox())!;
  return { src: await picture.getAttribute('src'), width: box.width, height: box.height };
};

test('the site’s logo takes the place of the mark and the wordmark, the dark one in dark; only the one shown is fetched, and a change of scheme needs no reload', async ({
  browser,
  baseURL,
}) => {
  await brand('feddit', 'Harbour Lane');
  await setSitePictures({ logo: pictures.logo, logo_dark: pictures.dark });
  const sizes = { light: { width: 200, height: 32 }, dark: { width: 120, height: 32 } };
  const sources: Record<string, string | null> = {};
  for (const [chosen, system, shows] of [
    ['light', 'dark', 'light'],
    ['dark', 'light', 'dark'],
    ['system', 'light', 'light'],
    ['system', 'dark', 'dark'],
  ] as const) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: system });
    const at = `${chosen}, the system ${system}`;
    try {
      await context.addCookies([{ ...prefsCookie('card', chosen), url: baseURL! }]);
      const page = await context.newPage();
      const asked = fetched(page);
      await gotoHydrated(page, '/');
      const home = page.locator('.pb-brand');
      const { src, ...size } = await shownPicture(home);
      expect(size, at).toEqual(sizes[shows]);
      await expect(home.locator('svg'), at).toHaveCount(0);
      await expect(home, at).toHaveAccessibleName('Harbour Lane');
      expect(src, at).toBe((sources[shows] ??= src));
      expect([...new Set(asked)], at).toEqual([src]);
      if (chosen !== 'system') continue;
      const other = shows === 'light' ? 'dark' : 'light';
      await page.emulateMedia({ colorScheme: other });
      expect(await shownPicture(home), at).toMatchObject(sizes[other]);
    } finally {
      await context.close();
    }
  }
  expect(sources.light).not.toBe(sources.dark);
});

test('the logo’s space is kept before it loads, and a small one is not enlarged', async ({ page }) => {
  await brand('feddit', 'Harbour Lane');
  const box = () =>
    page.locator('.pb-brand img').evaluate((img) => (({ width, height }) => ({ width, height }))(img.getBoundingClientRect()));
  await page.route('**/media/site/*', () => undefined); // never answered
  await setSitePictures({ logo: pictures.logo });
  await gotoHydrated(page, '/');
  expect(await box()).toEqual({ width: 200, height: 32 });
  await setSitePictures({ logo: png(60, 20, [18, 48, 61]) });
  await gotoHydrated(page, '/');
  expect(await box()).toEqual({ width: 60, height: 20 });
});

test('a light logo alone shows in both schemes; a dark one alone leaves Feddit’s logo in light', async ({ page }) => {
  await brand('feddit', 'Harbour Lane');
  const home = page.locator('.pb-brand');
  await setSitePictures({ logo: pictures.logo });
  await gotoHydrated(page, '/');
  const light = await shownPicture(home);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-muxui-color-scheme', 'dark');
  expect(await shownPicture(home)).toEqual(light);

  await setSitePictures({ logo_dark: pictures.dark });
  await page.emulateMedia({ colorScheme: 'light' });
  const asked = fetched(page);
  await gotoHydrated(page, '/');
  await expect(home.locator('svg')).toBeVisible();
  await expect(home.locator('img:visible')).toHaveCount(0);
  expect(asked).toEqual([]);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await shownPicture(home)).toMatchObject({ width: 120, height: 32 });
  await expect(home.locator('svg')).toBeHidden();
});

test('on a phone the bar shows the favicon, or beside a logo without one the site’s name; the drawer shows the logo, fetched when it opens', async ({
  browser,
}) => {
  await brand('feddit', 'Harbour Lane');
  await setSitePictures({ logo: pictures.logo, favicon: pictures.favicon });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  try {
    const asked = fetched(page);
    await gotoHydrated(page, '/');
    const bar = page.locator('.pb-bar-brand');
    const favicon = await shownPicture(bar);
    expect(favicon).toMatchObject({ width: 32, height: 32 });
    await expect(bar).toHaveAccessibleName('Harbour Lane');
    await expect(bar).toHaveText('');
    expect([...new Set(asked)]).toEqual([favicon.src]);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const drawn = page.locator('.pb-drawer-brand');
    // In proportion in the room beside the close button, which is a little less than the logo's 200px.
    const logo = await shownPicture(drawn);
    expect(logo.width).toBeLessThanOrEqual(200);
    expect(logo.width).toBeGreaterThan(180);
    expect(logo.width / logo.height).toBeCloseTo(400 / 64, 1);
    const [link, close] = [(await drawn.boundingBox())!, (await page.getByRole('button', { name: 'Close navigation' }).boundingBox())!];
    expect(link.x + link.width).toBeLessThanOrEqual(close.x);
    await expect(drawn).toHaveAccessibleName('Harbour Lane');
    await expectAccessibleOnPhone(page);

    await setSitePictures({ logo: pictures.logo });
    await gotoHydrated(page, '/');
    await expect(bar).toHaveText('Harbour Lane');
    await expect(bar.locator('img, svg')).toHaveCount(0);
  } finally {
    await page.context().close();
  }
});

test('the favicon is the one icon and the one touch icon, with a pack or without, and a change shows without a reload', async ({
  page,
  request,
}) => {
  await setSitePictures({ favicon: pictures.favicon });
  for (const pack of ['feddit', ''] as const) {
    await brand(pack, 'Harbour Lane');
    await gotoHydrated(page, '/');
    const links = await icons(page);
    expect(links.map(({ rel }) => rel)).toEqual(['icon', 'apple-touch-icon']);
    expect(links[0]!.href).toBe(links[1]!.href);
    const response = await request.get(links[0]!.href);
    expect([response.status(), response.headers()['content-type']]).toEqual([200, 'image/png']);
    // A favicon alone leaves Feddit's logo in the header.
    await expect(page.locator('.pb-brand svg')).toBeVisible();
  }
  // As the settings page does after a change: the root loader runs again, in the same document.
  const refresh = () =>
    page.evaluate(() => (window as unknown as { __TSR_ROUTER__: { invalidate(): Promise<void> } }).__TSR_ROUTER__.invalidate());
  await page.evaluate(() => (document.documentElement.dataset.same = '1'));
  const [before] = await icons(page);
  await setSitePictures({ logo: pictures.logo, favicon: png(180, 180, [226, 112, 58]) });
  await refresh();
  expect(await shownPicture(page.locator('.pb-brand'))).toMatchObject({ width: 200, height: 32 });
  await expect.poll(async () => (await icons(page)).map(({ rel }) => rel)).toEqual(['icon', 'apple-touch-icon']);
  expect((await icons(page))[0]!.href).not.toBe(before!.href);
  await setSitePictures({});
  await refresh();
  await expect(page.locator('.pb-brand svg')).toBeVisible();
  await expect.poll(async () => (await icons(page)).map(({ rel }) => rel)).toEqual(['icon', 'icon', 'apple-touch-icon']);
  await expect(page.locator('html')).toHaveAttribute('data-same', '1');
});
