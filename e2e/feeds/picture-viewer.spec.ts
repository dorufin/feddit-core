import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { pickView } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// An image post's picture opens in the viewer over the feed (packages/ui/src/picture-viewer). The reader's Subscribed
// feed is the depth seed's under a title of its own, so the depth spec can run beside it; its pictures are this
// instance's own and answered here. One worker, as a new run of that seed takes the last one's posts away.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

const run = (...args: string[]) =>
  execFileSync('node', ['packages/core/src/testing/seed-depth.ts', ...args], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' });
let seed: { password: string; name: string; suffix: string };
const title = (n: number) => `Viewer ${seed.suffix} ${String(n).padStart(3, '0')}`;
test.beforeAll(() => {
  seed = JSON.parse(run('titled', 'Viewer')) as typeof seed;
  run('picture', 'true', title(6), title(7));
  run('link', title(8), 'https://example.com/article');
});

const viewer = (page: Page) => page.getByRole('dialog', { name: title(6) });
const picture = (page: Page) => page.getByRole('link', { name: `View picture: ${title(6)}` });
const scrolled = (page: Page) => page.evaluate(() => Math.round(scrollY));

/** Subscribed in `view`, scrolled to the picture post, its picture loaded. Counts the feed's reads from here on. */
async function atPicture(page: Page, view: 'Card' | 'Compact') {
  await page.route('**/depth-pictures/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#486"/></svg>',
    }),
  );
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${seed.name}`, seed.password);
  await landed(page, '/');
  await gotoHydrated(page, '/subscribed?sort=new');
  await pickView(page, view);
  await picture(page).evaluate((link) => link.scrollIntoView({ block: 'center' }));
  await expect
    .poll(() =>
      picture(page)
        .locator('img')
        .evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth),
    )
    .toBe(800);
  const reads: string[] = [];
  page.on('request', (request) => {
    if (/"feed","sort","period"/.test(decodeURIComponent(request.url()))) reads.push(request.url());
  });
  return { reads, at: { url: page.url(), y: await scrolled(page), entries: await page.evaluate(() => history.length) } };
}

for (const view of ['Card', 'Compact'] as const)
  test(`a picture opens over the feed from ${view}, and Escape and Back close it and leave the feed as it was`, async ({ page }) => {
    const { reads, at } = await atPicture(page, view);
    expect(at.y).toBeGreaterThan(0);
    for (const close of [
      () => page.keyboard.press('Escape'),
      () => page.goBack(),
      () => page.getByRole('button', { name: 'Close' }).click(),
    ]) {
      await picture(page).click();
      await expect(viewer(page)).toBeFocused();
      await close();
      await expect(viewer(page)).toHaveCount(0);
      await expect(picture(page)).toBeFocused();
      expect(page.url()).toBe(at.url);
      expect(await scrolled(page)).toBe(at.y);
    }
    // The feed was not read again, and the viewer's history entry was the same one each time.
    expect(reads).toEqual([]);
    expect(await page.evaluate(() => history.length)).toBe(at.entries + 1);
  });

test('from the keyboard: Enter opens it, plus and 0 zoom, Tab stays inside, and it passes axe in both schemes', async ({ page }) => {
  await atPicture(page, 'Card');
  await picture(page).press('Enter');
  await expect(viewer(page)).toBeFocused();
  await page.keyboard.press('+');
  await expect(viewer(page)).toHaveAttribute('data-zoomed', '');
  await page.keyboard.press('0');
  await expect(viewer(page)).not.toHaveAttribute('data-zoomed');
  await page.keyboard.press('Tab');
  await expect(viewer(page).getByRole('link', { name: 'Open post' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(viewer(page).getByRole('button', { name: 'Close' })).toBeFocused();
  for (const scheme of ['light', 'dark']) {
    await page.evaluate((value) => document.documentElement.setAttribute('data-muxui-color-scheme', value), scheme);
    const { violations } = await new AxeBuilder({ page }).include('.pb-viewer').analyze();
    expect(violations, scheme).toEqual([]);
  }
});

test('Open post goes to the post, and Back from there is the feed, at the same row', async ({ page }) => {
  const { at } = await atPicture(page, 'Card');
  await picture(page).click();
  await viewer(page).getByRole('link', { name: 'Open post' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title(6));
  await expect(viewer(page)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(at.url);
  await expect(viewer(page)).toHaveCount(0);
  await expect.poll(async () => Math.abs((await scrolled(page)) - at.y)).toBeLessThanOrEqual(1);
});

test('a press with Command or Control held opens the post in a new tab, and the title and a link post are as they were', async ({
  page,
}) => {
  await atPicture(page, 'Compact');
  const tab = page.context().waitForEvent('page');
  await picture(page).click({ modifiers: ['ControlOrMeta'] });
  await expect(await tab).toHaveURL((await picture(page).getAttribute('href'))!);
  await expect(viewer(page)).toHaveCount(0);
  const linkPost = page.locator('.pb-post', { hasText: title(8) });
  await expect(linkPost.locator('.pb-post__thumb')).toHaveAttribute('aria-hidden', 'true');
  await linkPost.locator('.pb-post__thumb').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title(8));
});
