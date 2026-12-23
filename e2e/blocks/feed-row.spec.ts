import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Browser, type Page, type Request } from '@playwright/test';
import { signIn } from '../auth/support.ts';
import { SUPPORTED_LOCALES } from '../../packages/web/src/i18n/negotiate.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// A feed row's More menu holds Report and Block, as the post page's More menu does, in Card and Compact: Report
// opens the same dialog and gives focus back to the menu's trigger; Block posts the same request and the feed
// comes back without the author's posts. Copying the link is the Share button's. Signed out, a post of this site has no
// More menu but in Compact on a phone, whose row has no Share. Viewers v5 and v6 are this
// file's (slots.spec.ts takes v1 to v4); each joins the seed's community, so its Subscribed feed has the rows (a
// community page's rows carry no menu).
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

type Seed = {
  password: string;
  viewers: string[];
  friend: { name: string };
  community: { name: string };
  posts: { friend: string; friendTitle: string };
};

let seed: Seed;
test.beforeAll(() => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-e1.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  seed = JSON.parse(out) as Seed;
});

async function signedIn(browser: Browser, name: string, density: 'card' | 'compact', baseURL: string): Promise<Page> {
  const context = await browser.newContext();
  await context.addCookies([{ name: 'feddit_core_prefs', value: `density=${density}&scheme=system`, url: baseURL }]);
  const page = await context.newPage();
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${name}`, seed.password);
  await page.waitForURL('/');
  await gotoHydrated(page, `/c/${seed.community.name}`);
  const join = page.getByRole('button', { name: 'Join', exact: true });
  if (await join.isVisible()) {
    await join.click();
    await expect(page.getByRole('button', { name: 'Joined' })).toBeVisible();
  }
  await gotoHydrated(page, '/subscribed?sort=new');
  return page;
}

const isBlockPost = (request: Request) => request.method() === 'POST' && new URL(request.url()).pathname === '/settings/blocks';
const row = (page: Page) => page.locator('.feed-list article').filter({ hasText: seed.posts.friendTitle });
const more = (page: Page) => row(page).getByRole('button', { name: `More actions for ${seed.posts.friendTitle}`, exact: true });

for (const density of ['card', 'compact'] as const) {
  test(`Report from a feed row's menu opens the post's report dialog and gives focus back, in ${density}`, async ({ browser, baseURL }) => {
    const page = await signedIn(browser, seed.viewers[4]!, density, baseURL!);
    await expect(row(page)).toHaveAttribute('data-density', density);
    await more(page).click();
    // The post page's order. The link is in the Share button's menu.
    await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText([/^Save/, /^Report/, /^Block/]);
    await page.getByRole('menuitem', { name: 'Report', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Report this post' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(more(page)).toBeFocused();
    await page.context().close();
  });
}

test("Block from a feed row's menu blocks the author and the feed comes back without their posts", async ({ browser, baseURL }) => {
  const page = await signedIn(browser, seed.viewers[5]!, 'compact', baseURL!);
  await expect(row(page)).toHaveCount(1);
  await more(page).click();
  const answer = page.waitForResponse((response) => isBlockPost(response.request()));
  await page.getByRole('menuitem', { name: 'Block', exact: true }).click();
  expect((await answer).ok()).toBe(true);
  await expect(row(page)).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe('/subscribed');
  await page.goto('/settings/blocks?tab=people');
  await expect(page.getByRole('grid', { name: 'Blocked People' })).toContainText(seed.friend.name);
  await page.context().close();
});

test('signed out, a post of this site has Share and no More, before scripts run and after, and its lines keep their place', async ({
  browser,
  baseURL,
}) => {
  for (const density of ['card', 'compact'] as const) {
    const places = [];
    for (const javaScriptEnabled of [false, true]) {
      const context = await browser.newContext({ baseURL, javaScriptEnabled });
      await context.addCookies([{ name: 'feddit_core_prefs', value: `density=${density}&scheme=system`, url: baseURL! }]);
      const page = await context.newPage();
      if (javaScriptEnabled) await gotoHydrated(page, '/local?sort=new');
      else await page.goto('/local?sort=new');
      const first = page.locator('.feed-list article').first();
      await expect(first).toHaveAttribute('data-density', density);
      await expect(first.getByRole('button', { name: /^More actions for / })).toHaveCount(0);
      await expect(first.getByRole('button', { name: 'Share' })).toHaveCount(javaScriptEnabled ? 1 : 0);
      const tops = await first.evaluate((row) =>
        ['.pb-post__meta', '.pb-post__title', '.pb-post__actions'].map((part) =>
          Math.round(row.querySelector(part)!.getBoundingClientRect().top - row.getBoundingClientRect().top),
        ),
      );
      places.push(tops);
      await context.close();
    }
    expect(places[1], density).toEqual(places[0]);
  }
});

// On a phone Compact's row has no Share: its items are in the More menu. The menu sits in the row's top right
// corner, on the meta line, and the
// action row (expand, the vote, comments) keeps one line.
for (const locale of SUPPORTED_LOCALES) {
  test.describe(locale, () => {
    test.use({ locale, extraHTTPHeaders: { 'Accept-Language': locale } });
    test(`on a phone Compact puts Share's items in the row's menu and keeps the action row on one line (${locale})`, async ({
      page,
      context,
      baseURL,
    }) => {
      await context.addCookies([{ name: 'feddit_core_prefs', value: 'density=compact&scheme=system', url: baseURL! }]);
      await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: async () => undefined }));
      for (const width of [320, 360]) {
        await page.setViewportSize({ width, height: 800 });
        await gotoHydrated(page, '/local?sort=new');
        const first = page.locator('.feed-list article').first();
        await expect(first.getByRole('button', { name: 'Share' })).toHaveCount(0);
        const layout = await first.evaluate((row) => {
          const box = (selector: string) => row.querySelector(selector)!.getBoundingClientRect();
          const tops = [...row.querySelectorAll('.pb-post__actions > *')]
            .map((item) => item.getBoundingClientRect())
            .filter((item) => item.width > 0)
            .map((item) => Math.round(item.top));
          const more = box('.pb-save-trigger');
          const meta = box('.pb-post__meta');
          return {
            lines: new Set(tops).size,
            inCorner: more.top < meta.bottom && Math.round(row.getBoundingClientRect().right - more.right) <= 16,
          };
        });
        expect(layout, `${width}px`).toEqual({ lines: 1, inCorner: true });
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBe(width);
      }
      await page
        .locator('.feed-list article')
        .first()
        .getByRole('button', { name: /^More actions for / })
        .click();
      await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText(['Copy post link', 'Share via…']);
    });
  });
}
