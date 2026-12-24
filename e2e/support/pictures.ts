import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import { gotoHydrated } from './route-marker.ts';

// What the specs of the viewer on a post's page share (e2e/post/picture.spec.ts, e2e/comments/pictures.spec.ts).

export interface PictureSeed {
  suffix: string;
  /** The community the posts are in, with a picture in its description, and an account to sign in with. */
  community: string;
  reader: { name: string; password: string };
  /** An image post; one with alt text; a post whose text has pictures; a post with a comment that has one; that comment. */
  image: string;
  described: string;
  text: string;
  thread: string;
  comment: string;
}

export const seedPictures = () =>
  JSON.parse(
    execFileSync('node', ['packages/core/src/testing/seed-pictures.ts'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
  ) as PictureSeed;

const sizes: Record<string, [width: number, height: number, fill: string]> = {
  wide: [1600, 1000, '#268'],
  tall: [300, 420, '#486'],
  emoji: [20, 20, '#fc0'],
};

/** Opens a page of the seed's, its pictures answered here (`missing` fails). */
export async function openWithPictures(page: Page, path: string) {
  await page.context().route(/\/media\/[a-z]+\.svg$/, (route) => {
    const size = sizes[/([a-z]+)\.svg$/.exec(route.request().url())![1]!];
    if (!size) return route.fulfill({ status: 404 });
    const [width, height, fill] = size;
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="${fill}"/></svg>`,
    });
  });
  await gotoHydrated(page, path);
}

export const openPost = (page: Page, id: string) => openWithPictures(page, `/post/${id}`);

export const viewer = (page: Page) => page.locator('.pb-viewer');

/** Scrolls to the picture in the middle of the window, loaded. */
export async function reach(picture: Locator) {
  await picture.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect
    .poll(() =>
      picture.evaluate((el) => {
        const image = el instanceof HTMLImageElement ? el : el.querySelector('img')!;
        return image.complete && image.naturalWidth > 0;
      }),
    )
    .toBe(true);
}

/** Opens `picture` once per way to close it, and expects the picture and Close alone, then the page as it was, focus on the picture. */
export async function opensAndCloses(page: Page, picture: Locator, name: string) {
  await reach(picture);
  const at = await page.evaluate(() => ({ y: Math.round(scrollY), href: location.href, entries: history.length }));
  expect(at.y).toBeGreaterThan(0);
  const close = viewer(page).getByRole('button', { name: 'Close' });
  for (const leave of [() => page.keyboard.press('Escape'), () => page.goBack(), () => close.click()]) {
    await picture.click();
    await expect(viewer(page)).toBeFocused();
    await expect(viewer(page)).toHaveRole('dialog');
    await expect(viewer(page)).toHaveAccessibleName(name);
    await expect(viewer(page).locator('a, button')).toHaveCount(1);
    await expect(close).toBeVisible();
    expect(await viewer(page).textContent()).toBe('');
    await leave();
    await expect(viewer(page)).toHaveCount(0);
    await expect(picture).toBeFocused();
    expect(await page.evaluate(() => ({ y: Math.round(scrollY), href: location.href }))).toEqual({ y: at.y, href: at.href });
  }
  // One entry whichever way it closed; an earlier picture's, left ahead by Back, is written over.
  expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(at.entries + 1);
}
