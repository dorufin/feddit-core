import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { skipWithoutKit } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// PostRow (PostCard) in Card and Compact, the always-visible density control, and the display cookie:
// the chosen density and scheme survive a reload and are in the server's HTML, so nothing flashes.
test.beforeEach(({ request }) => skipWithoutKit(request));

/** A visitor's dark mode switch at the sidebar's foot: a toggle button, pressed when dark. */
const darkModeSwitch = (page: Page) => page.getByRole('complementary', { name: 'Sidebar' }).getByRole('button', { name: 'Dark mode' });

test('the same post lays out differently in Card and Compact', async ({ page }) => {
  await gotoHydrated(page, '/kit');
  // A text post: the excerpt is shown in Card only (Compact's expand toggle opens it).
  const excerpt = (density: string) => page.locator(`[data-testid="kit-density-${density}"] article`).nth(1).locator('.pb-post__excerpt');
  await expect(excerpt('card')).toBeVisible();
  await expect(excerpt('compact')).toHaveCount(0);

  // A link post: Card puts a picture beside the title and the link line under it; Compact a smaller tile at the
  // start, with the link's domain on it, 1rem from the text, and the title whole (never cut short).
  const link = (density: string) => page.locator(`[data-testid="kit-density-${density}"] article`).first();
  const cardThumb = await link('card').locator('.pb-post__thumb').boundingBox();
  const cardTitle = await link('card').locator('.pb-post__title').boundingBox();
  await expect(link('card').locator('.pb-link-preview')).toBeVisible();
  expect(cardThumb!.x).toBeGreaterThanOrEqual(cardTitle!.x + cardTitle!.width);
  const tile = (await link('compact').locator('.pb-post__thumb').boundingBox())!;
  const title = (await link('compact').locator('.pb-post__title').boundingBox())!;
  expect(tile.width).toBeLessThan(cardThumb!.width);
  expect(Math.round(tile.width)).toBe(104);
  expect(Math.round(tile.height)).toBe(78);
  // A 1rem gap between the tile and the text.
  expect(Math.round(title.x - (tile.x + tile.width))).toBe(16);
  expect(
    await link('compact')
      .locator('.pb-post__title a')
      .evaluate((a) => a.scrollWidth <= a.clientWidth + 1),
  ).toBe(true);
  await expect(link('compact').locator('.pb-post__tile-domain')).toHaveText('join-lemmy.org');
  expect((await link('compact').boundingBox())!.height).toBeLessThan((await link('card').boundingBox())!.height);
});

test('a stored Classic renders as Compact, and the switch offers Card and Compact only', async ({ page, context, baseURL, request }) => {
  const html = await (await request.get('/kit', { headers: { cookie: 'feddit_core_prefs=density=classic&scheme=system' } })).text();
  expect(/data-testid="kit-feed"[^]*?<article[^>]*data-density="(\w+)"/.exec(html)?.[1]).toBe('compact');
  await context.addCookies([{ name: 'feddit_core_prefs', value: 'density=classic&scheme=system', url: baseURL! }]);
  await gotoHydrated(page, '/kit');
  const control = page.getByRole('radiogroup', { name: 'View' });
  await expect(control.getByRole('radio')).toHaveText(['Card', 'Compact']);
  await expect(control.getByRole('radio', { name: 'Compact' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('kit-feed').locator('article').first()).toHaveAttribute('data-density', 'compact');
});

/** Compact, for a test of the kit's feed: the default view is Card. */
const compact = (context: BrowserContext, baseURL: string) =>
  context.addCookies([{ name: 'feddit_core_prefs', value: 'density=compact&scheme=system', url: baseURL }]);

test('Compact is two columns at every width: the tile, and everything else beside it, with nothing scrolling sideways', async ({
  page,
  context,
  baseURL,
}) => {
  await compact(context, baseURL!);
  for (const width of [320, 360, 820, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await gotoHydrated(page, '/kit');
    const rows = await page
      .getByTestId('kit-feed')
      .locator('article')
      .evaluateAll((rows) =>
        rows.map((row) => {
          const box = (selector: string) => row.querySelector(selector)!.getBoundingClientRect();
          const tile = box('.pb-post__tile');
          const content = ['.pb-post__meta', '.pb-post__title', '.pb-post__actions'].map(box);
          return {
            beside: content.every((part) => part.left >= tile.right + 16 && part.right <= row.getBoundingClientRect().right + 0.5),
            gap: Math.round(content[0]!.left - tile.right),
          };
        }),
      );
    for (const row of rows) expect(row, `${width}px`).toEqual({ beside: true, gap: 16 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBe(width);
  }
});

test("Compact's expand toggle opens a post's picture or text in its row and closes it again", async ({ page, context, baseURL }) => {
  await compact(context, baseURL!);
  await gotoHydrated(page, '/kit');
  const feed = page.getByTestId('kit-feed');
  const row = (title: string) => feed.locator('article').filter({ has: page.getByRole('heading', { name: title }) });
  const image = row('Rack day: finally labelled every cable');
  const toggle = image.getByRole('button', { name: 'Show picture' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const region = page.locator(`#${await toggle.getAttribute('aria-controls')}`);
  await expect(region).toBeHidden();
  // Where the rows above stand on the page (not in the viewport: a click may scroll it).
  const tops = () =>
    feed.locator('article').evaluateAll((rows) => {
      const opened = rows.findIndex((row) => row.querySelector('[aria-controls]')?.getAttribute('aria-label')?.endsWith('picture'));
      return rows.slice(0, opened + 1).map((row) => row.getBoundingClientRect().top + scrollY);
    });
  const above = await tops();
  await toggle.click();
  const hide = image.getByRole('button', { name: 'Hide picture' });
  await expect(hide).toHaveAttribute('aria-expanded', 'true');
  await expect(hide).toBeFocused();
  await expect(region.locator('img')).toBeVisible();
  // Opening grows this row only: nothing above it moves.
  expect(await tops()).toEqual(above);
  await hide.click();
  await expect(image.getByRole('button', { name: 'Show picture' })).toHaveAttribute('aria-expanded', 'false');
  await expect(region).toBeHidden();

  const text = row('Which sort do you leave your home feed on?');
  await text.getByRole('button', { name: 'Show text' }).click();
  await expect(text.locator('.pb-post__open .pb-post__excerpt')).toBeVisible();
  await expect(text.getByRole('button', { name: 'Hide text' })).toHaveAttribute('aria-expanded', 'true');

  // A link has nothing to open.
  await expect(
    row('Lemmy 1.0 changes how Lock and Flag federate: what to test on Mbin and PieFed').getByRole('button', {
      name: 'Nothing to show here',
    }),
  ).toBeDisabled();
});

test("a sensitive post's Compact tile keeps Classic's cover; Show reveals it, and the expand toggle opens the picture", async ({
  page,
  context,
  baseURL,
}) => {
  await compact(context, baseURL!);
  await gotoHydrated(page, '/kit');
  const post = page.getByTestId('kit-feed').locator('article[data-sensitive]');
  await expect(post).toHaveAttribute('data-hidden', 'true');
  await expect(post.locator('.pb-post__tile .pb-cover[data-size="thumb"]')).toBeVisible();
  await expect(post.locator('img')).toHaveCount(0);
  // Opened while covered, the picture is under Card's cover too.
  await post.getByRole('button', { name: 'Show picture' }).click();
  await expect(post.locator('.pb-post__open .pb-cover')).toBeVisible();
  await post.locator('.pb-post__tile').getByRole('button', { name: 'Show', exact: true }).click();
  await expect(post).not.toHaveAttribute('data-hidden');
  await expect(post.locator('.pb-post__tile img')).toBeVisible();
  await expect(post.locator('.pb-post__open img')).toBeVisible();
  await post.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(post).toHaveAttribute('data-hidden', 'true');
  await expect(post.locator('img')).toHaveCount(0);
});

test('a sensitive post is covered until shown, and covered again by Hide', async ({ page }) => {
  // Card is the default view.
  await gotoHydrated(page, '/kit');
  const post = page.getByTestId('kit-feed').locator('article[data-sensitive]');
  await expect(post).toHaveAttribute('data-hidden', 'true');
  // Covered, the picture is not in the page at all.
  await expect(post.locator('img')).toHaveCount(0);
  await post.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(post).not.toHaveAttribute('data-hidden');
  await expect(post.locator('.pb-post__thumb img')).toBeVisible();
  // Focus moves to what was revealed, so the next Tab continues there.
  await expect(post.locator('.pb-cover-revealed')).toBeFocused();
  await post.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(post).toHaveAttribute('data-hidden', 'true');
  await expect(post.getByRole('button', { name: 'Show', exact: true })).toBeFocused();
});

test('the density control switches the feed and the choice survives a reload', async ({ page, context, request }) => {
  await gotoHydrated(page, '/kit');
  const feed = page.getByTestId('kit-feed').locator('article').first();
  const control = page.getByRole('radiogroup', { name: 'View' });
  // A reader with no saved choice gets Card.
  await expect(control.getByRole('radio', { name: 'Card' })).toHaveAttribute('aria-checked', 'true');
  await expect(feed).toHaveAttribute('data-density', 'card');

  // The first tap after the marker works, and the cookie is stored before the page reloads.
  await control.getByRole('radio', { name: 'Compact' }).click();
  await expect(feed).toHaveAttribute('data-density', 'compact');
  await expect
    .poll(async () => (await context.cookies()).find(({ name }) => name === 'feddit_core_prefs')?.value)
    .toBe('density=compact&scheme=system');

  await page.reload();
  await expect(page.getByTestId('kit-feed').locator('article').first()).toHaveAttribute('data-density', 'compact');
  await expect(page.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name: 'Compact' })).toHaveAttribute(
    'aria-checked',
    'true',
  );

  // The server rendered it: the HTML itself carries the density, so there is no flash before hydration.
  // A stored true black (no longer offered) renders as Mux UI's dark scheme.
  const html = await (await request.get('/kit', { headers: { cookie: 'feddit_core_prefs=density=card&scheme=black' } })).text();
  expect(/data-testid="kit-feed"[^]*?<article[^>]*data-density="(\w+)"/.exec(html)?.[1]).toBe('card');
  expect(html).toMatch(/<html[^>]*data-scheme="dark"/);
  expect(html).toMatch(/<html[^>]*data-muxui-color-scheme="dark"/);
});

test('two quick changes both reach the cookie, on a slow connection', async ({ page, context }) => {
  // Scheme, then density, while the first save is still waiting for its answer. Saves that went
  // out together would each merge their one change into the same old cookie, and the later answer
  // would drop the other change; saves go out one at a time, each with both values.
  await gotoHydrated(page, '/kit');
  const session = await context.newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: -1, uploadThroughput: -1 });

  await darkModeSwitch(page).click();
  await page.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name: 'Compact' }).click();
  const stored = async () => (await context.cookies()).find(({ name }) => name === 'feddit_core_prefs')?.value;
  await expect.poll(stored, { timeout: 10_000 }).toBe('density=compact&scheme=dark');
  // The last answer has landed: the cookie does not drift back.
  await page.waitForTimeout(1_500);
  expect(await stored()).toBe('density=compact&scheme=dark');

  await session.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
  await expect(page.getByTestId('kit-feed').locator('article').first()).toHaveAttribute('data-density', 'compact');
});

test('a page with scripts off still shows the stored density and scheme', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  await context.addCookies([{ name: 'feddit_core_prefs', value: 'density=card&scheme=black', url: baseURL! }]);
  const page = await context.newPage();
  await page.goto('/kit');
  await expect(page.getByTestId('kit-feed').locator('article').first()).toHaveAttribute('data-density', 'card');
  // A stored true black (no longer offered) renders as Mux UI's own dark scheme.
  await expect(page.locator('html')).toHaveAttribute('data-muxui-color-scheme', 'dark');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe('rgb(0, 0, 0)');
  await context.close();
});

test("a visitor's dark mode switch changes the scheme, and it is stored", async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await gotoHydrated(page, '/kit');
  const toggle = darkModeSwitch(page);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-muxui-color-scheme', 'dark');
  // Mux UI's own dark surface, not #000.
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe('rgb(0, 0, 0)');
  await expect.poll(async () => (await context.cookies()).find(({ name }) => name === 'feddit_core_prefs')?.value).toContain('scheme=dark');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('html')).toHaveAttribute('data-muxui-color-scheme', 'light');
  await expect
    .poll(async () => (await context.cookies()).find(({ name }) => name === 'feddit_core_prefs')?.value)
    .toContain('scheme=light');
});

test('"system" follows the operating system before the first paint', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ colorScheme: 'dark', baseURL });
  const page = await context.newPage();
  await page.goto('/kit');
  // The inline script switched the scheme while the page loaded, with no cookie yet.
  await expect(page.locator('html')).toHaveAttribute('data-muxui-color-scheme', 'dark');
  await page.locator('html[data-hydrated="1"]').waitFor();
  await expect(page.locator('html')).toHaveAttribute('data-muxui-color-scheme', 'dark');
  await context.close();
});
