import { expect, test, type Page } from '@playwright/test';
import { gotoHydrated } from '../support/route-marker.ts';

// Fetching a page's data ahead (shell/client-links.ts): a mouse resting on a link fetches its page's data, so
// the click that follows needs no request of its own; a page whose loader writes or spends something is never
// fetched ahead.
test.use({ viewport: { width: 1440, height: 900 } });

/** The router's data requests the page makes from now on. */
function dataRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/_serverFn/')) seen.push(request.url());
  });
  return seen;
}

const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Sidebar' });

test('a mouse resting on a feed link fetches its page, and the click then asks for nothing', async ({ page }) => {
  await gotoHydrated(page, '/all');
  const seen = dataRequests(page);
  const popular = sidebar(page).getByRole('link', { name: 'Popular', exact: true });
  const fetched = page.waitForResponse((response) => new URL(response.url()).pathname.startsWith('/_serverFn/'));
  await popular.hover();
  await fetched;
  expect(seen).toHaveLength(1);
  await popular.click();
  await page.waitForURL('**/popular');
  await expect(page.locator('#pb-main main.feed')).toBeVisible();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'Popular' })).toBeVisible();
  expect(seen).toHaveLength(1);
});

test('a link whose page spends something on load (sign-up) is never fetched ahead', async ({ page }) => {
  await gotoHydrated(page, '/all');
  const seen = dataRequests(page);
  await page.getByRole('banner').getByRole('link', { name: 'Sign up' }).hover();
  // Well past the rest the feed link above needed.
  await page.waitForTimeout(1_000);
  expect(seen).toEqual([]);
});
