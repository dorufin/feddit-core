import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { closePools } from '../../packages/core/src/db/pools.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { png, setSitePictures } from '../support/site-pictures.ts';
import { barPaths, bars, expectBarsFit, signedInPage, siteNames } from './phone-bars.ts';

// The phone's top bar where it shows the site's name: on a site with a logo and no favicon. It sets the logo, which
// every page reads, so it is a serial spec, and empties the pictures after.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database to set the logo (DATABASE_URL)');
test.beforeAll(() => setSitePictures({ logo: png(400, 64, [18, 48, 61]) }));
test.afterAll(async () => {
  await setSitePictures({});
  await closePools();
});

for (const signedIn of [false, true]) {
  test(`beside the site's name everything in the bars fits at 320 and 360 px, signed ${signedIn ? 'in' : 'out'}`, async ({
    page,
    browser,
  }) => {
    const viewer = signedIn ? await signedInPage(browser) : page;
    for (const width of [320, 360]) {
      await viewer.setViewportSize({ width, height: 700 });
      // The inbox's bar once cut the instance's name short ("e2.peb...").
      for (const path of barPaths(signedIn)) {
        await gotoHydrated(viewer, path);
        const name = viewer.locator('.pb-frame-vh .pb-bar-brand > .muxui-text');
        let short: Awaited<ReturnType<typeof bars>> | undefined;
        for (const [label, text] of Object.entries(siteNames)) {
          await name.evaluate((element, value) => (element.textContent = value), text);
          const at = `${width} px ${path}, ${label}`;
          const measured = await bars(viewer);
          expectBarsFit(measured, width, at);
          const { finder, menu, nameCut, headingLines, ellipsis } = measured;
          if (label === 'short') short = measured;
          // A short name fits whole everywhere, and a host's name where the bar has no title; a long one ends in an
          // ellipsis, and the finder and the menu keep the size they have beside a short one.
          if (label === 'short' || (label === 'host' && headingLines === null)) expect(nameCut, at).toBe(false);
          if (label === 'long') {
            expect(nameCut, at).toBe(true);
            expect(ellipsis, at).toBe('ellipsis');
            expect(finder.width, at).toBe(short!.finder.width);
            expect(menu.width, at).toBe(short!.menu.width);
          }
        }
      }
    }
    if (signedIn) await viewer.context().close();
  });
}

test("a feed's heading in the phone's bar stays whole at 320 and 360 px: the site's name gives way to it", async ({ page }) => {
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 700 });
    for (const path of ['/', '/moderating']) {
      await gotoHydrated(page, path);
      const name = page.locator('.pb-frame-vh .pb-bar-brand > .muxui-text');
      for (const text of [null, siteNames.long]) {
        if (text) await name.evaluate((element, value) => (element.textContent = value), text);
        const at = `${width} px ${path}${text ? ', a long name' : ''}`;
        const measured = await bars(page);
        expectBarsFit(measured, width, at);
        expect(measured.headingLines, at).toBe(1);
        const heading = (await page.locator('.pb-frame-vh h1').boundingBox())!;
        const sort = (await page.locator('.pb-frame-vh .feed-menus button:visible').first().boundingBox())!;
        expect(measured.finder.right, at).toBeLessThanOrEqual(heading.x + 0.5);
        expect(heading.x + heading.width, at).toBeLessThanOrEqual(sort.x + 0.5);
      }
    }
  }
});

test("on a narrow phone's post page a long site name gives way to the bar's menus", async ({ browser }) => {
  const seed = execFileSync('node', ['packages/core/src/testing/seed-b1.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  const { posts } = JSON.parse(seed) as { posts: { plain: string } };
  // Signed in: a visitor's bar has no More menu.
  const page = await signedInPage(browser);
  await page.setViewportSize({ width: 320, height: 700 });
  await gotoHydrated(page, `/post/${posts.plain}`);
  await expect(page.locator('.pb-frame-vh .post-menu')).toBeVisible();
  await page.locator('.pb-bar-brand > .muxui-text').evaluate((element, text) => (element.textContent = text), siteNames.long);
  const measured = await bars(page);
  expectBarsFit(measured, 320, 'the post page');
  expect(measured.nameCut).toBe(true);
  await page.context().close();
});

test("on a narrow phone the site's name leaves the bar room for one menu, the sorts with the views in it", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await gotoHydrated(page, '/');
  await expect(page.getByRole('button', { name: /^View: / })).toHaveCount(0);
  const menu = page.getByRole('button', { name: 'Sort: Hot; View: Card' });
  const box = (await menu.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
  await menu.press('Enter');
  // One of each group is checked, and the arrow keys go on from the sorts to the views.
  for (const name of ['Hot', 'Card']) await expect(page.getByRole('menuitemradio', { name, exact: true })).toBeChecked();
  for (const name of ['New', 'Old', 'Top', 'Card', 'Compact']) {
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole(name === 'Top' ? 'menuitem' : 'menuitemradio', { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Sort: Hot; View: Compact' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('on a narrow phone whose bar shows the site’s name, the info button gives way so the page’s name stays whole', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoHydrated(page, '/communities');
  const name = page.locator('.pb-bar-brand > .muxui-text');
  await expect(name).toBeVisible();
  const title = page.getByRole('heading', { level: 1, name: 'Communities' });
  // Names set on purpose, not the test host's: one as long as a test instance's host (CI's), and one too long for the bar.
  for (const text of ['ci.feddit-core.test', 'A community site with a very long name indeed']) {
    await name.evaluate((element, value) => (element.textContent = value), text);
    await expect(page.getByRole('button', { name: 'About the directory', exact: true }), text).toBeHidden();
    expect((await title.boundingBox())!.height, text).toBeLessThan(30);
    expect(await title.evaluate((heading) => heading.scrollWidth <= heading.clientWidth), text).toBe(true);
  }
});
