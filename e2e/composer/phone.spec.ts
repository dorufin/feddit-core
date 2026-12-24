import { expect, test, type BrowserContext, type Locator } from '@playwright/test';
import { expectAccessible } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import {
  drafts,
  choose,
  community,
  composeIn,
  openChooser,
  paste,
  pill,
  post,
  published,
  seed,
  type Seed,
  signedIn,
  text,
  title,
} from './support.ts';

// Create post on a phone: it fills the window, Close and Post over the writing and the tools under it, and the site's own
// bars are not there. And at 320px, where the longest names have nowhere to break.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

let world: Seed;
let poster: BrowserContext;
test.beforeAll(async ({ browser, baseURL }) => {
  world = seed();
  const first = await signedIn(browser, baseURL!, world.people.poster, world.password);
  poster = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, storageState: await first.storageState() });
  await first.close();
});
test.afterAll(() => poster.close());

const close = { name: 'Close', exact: true };

test('it fills the window between its two bars, which stay as the text runs past it, with targets of at least 24px', async () => {
  const page = await poster.newPage();
  await gotoHydrated(page, composeIn(world.communities.open.handle));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create post');
  await expect(page.getByRole('navigation', { name: 'Main' }).or(page.locator('.pb-app__tabs')).filter({ visible: true })).toHaveCount(0);
  const [top, foot] = [page.locator('.cmp__bar'), page.locator('.cmp__foot')];
  const place = async () => {
    const [a, b] = await Promise.all([top.boundingBox(), foot.boundingBox()]);
    return [a!.y, a!.width, Math.round(b!.y + b!.height), b!.width];
  };
  expect(await place()).toEqual([0, 390, 844, 390]);
  await expectAccessible(page);
  await text(page).fill(Array.from({ length: 80 }, (_, line) => `Line ${line}`).join('\n'));
  await page.evaluate(() => window.scrollTo(0, 700));
  expect(await place()).toEqual([0, 390, 844, 390]);
  await page.getByRole('button', { name: 'Markdown formatting' }).click();
  await expect(page.getByRole('button', { name: 'Bold' })).toBeVisible();
  for (const button of await page.locator('.cmp :is(button, a)').filter({ visible: true }).all()) {
    const box = (await button.boundingBox())!;
    expect(Math.min(box.width, box.height), (await button.getAttribute('aria-label')) ?? (await button.innerText())).toBeGreaterThanOrEqual(
      24,
    );
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.close();
});

test('the community is chosen from a sheet, its description opens beside it, and the post goes out from the top', async () => {
  const page = await poster.newPage();
  await gotoHydrated(page, '/');
  await page.getByRole('link', { name: 'Create', exact: true }).click();
  await page.waitForURL('**/submit');
  await choose(page, world.communities.open.handle);
  await expect(pill(page)).toBeFocused();
  await page.getByRole('button', { name: 'About this community' }).click();
  await expect(page.getByRole('dialog', { name: 'About this community' })).toContainText('Be civil');
  await page.keyboard.press('Escape');
  await title(page).fill('From a phone');
  await paste(page, 'https://example.test/phone');
  await expect(page.locator('.post-link')).toBeVisible();
  await post(page).click();
  await page.waitForURL(published);
  await page.goBack();
  await expect(page).toHaveURL('/');
  await page.close();
});

test('Close leaves at once with nothing written, and asks otherwise', async () => {
  const page = await poster.newPage();
  await gotoHydrated(page, '/subscribed');
  await page.getByRole('link', { name: 'Create', exact: true }).click();
  await page.getByRole('link', close).click();
  await page.waitForURL('**/subscribed');
  await page.getByRole('link', { name: 'Create', exact: true }).click();
  await title(page).fill('Half a thought');
  await page.getByRole('link', close).click();
  const asked = page.getByRole('alertdialog', { name: 'Save this as a draft?' });
  await asked.getByRole('button', { name: 'Keep writing' }).click();
  await expect(title(page)).toHaveValue('Half a thought');
  await page.getByRole('link', close).click();
  await asked.getByRole('button', { name: 'Discard' }).click();
  await page.waitForURL('**/subscribed');
  await page.close();
});

test('Close while the post is on its way asks nothing: it goes out, and its draft with it', async () => {
  const page = await poster.newPage();
  await gotoHydrated(page, '/subscribed');
  await page.getByRole('link', { name: 'Create', exact: true }).click();
  await choose(page, world.communities.open.handle);
  await title(page).fill('Closed on its way');
  let release!: () => void;
  const later = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/submit', async (route) => {
    if (route.request().method() === 'POST') await later;
    await route.continue();
  });
  const before = await drafts(page);
  await post(page).click();
  await page.getByRole('link', close).click();
  await page.waitForURL('**/subscribed');
  await expect(title(page)).toHaveCount(0);
  expect(await drafts(page)).toHaveLength(before.length + 1);
  release();
  await expect.poll(() => drafts(page)).toEqual(before);
  await page.close();
});

/** The element's box lies inside the box of `within` (a pixel of rounding allowed). */
async function inside(element: Locator, within: Locator) {
  const [box, outer] = await Promise.all([element.boundingBox(), within.boundingBox()]);
  expect(box!.x).toBeGreaterThanOrEqual(outer!.x - 1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(outer!.x + outer!.width + 1);
}

test('at 320px a name with nothing to break at stays inside the list, the pill and the window', async () => {
  const page = await poster.newPage();
  await page.setViewportSize({ width: 320, height: 800 });
  await gotoHydrated(page, '/submit');
  await openChooser(page);
  const list = page.getByRole('listbox', { name: 'Communities' });
  for (const { handle } of [world.communities.long, world.communities.farAway]) {
    const row = community(page, handle);
    await row.scrollIntoViewIfNeeded();
    await inside(row, list);
    await inside(row.locator('.cmp-row'), row);
  }
  await community(page, world.communities.long.handle).click();
  await expect(pill(page)).toBeFocused();
  await inside(pill(page), page.locator('.cmp__top'));
  for (const name of ['About this community', 'Drafts']) await inside(page.getByRole('button', { name }), page.locator('.cmp__top'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'About this community' }).click();
  const sheet = page.getByRole('dialog', { name: 'About this community' });
  for (const part of await sheet.locator('.cmp-who > .muxui-text').all()) await inside(part, sheet);
  await page.close();
});
