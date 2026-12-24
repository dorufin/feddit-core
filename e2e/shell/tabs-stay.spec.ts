import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { pickSort } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// A page whose tabs each load their own data keeps its header and tab row while the next tab loads
// (shell/kept-page.ts): only the list gives way to its skeleton, the row's mark moves to the pressed tab, and
// focus stays on it. The data is held until the checks are done, so the loading state is really seen.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.use({ viewport: { width: 1440, height: 900 } });

type E1 = { password: string; viewers: string[]; owner: { name: string }; community: { name: string } };
const seedE1 = (): E1 =>
  JSON.parse(
    execFileSync('node', ['packages/core/src/testing/seed-e1.ts', 'e2e'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
  ) as E1;

type Inbox = { password: string; reader: { name: string } };
const seedInbox = (): Inbox =>
  JSON.parse(execFileSync('node', ['e2e/notifications/seed.ts'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' })) as Inbox;

/** Holds every data request of the page's router until the returned release is called. */
async function holdData(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_serverFn/**', async (route) => {
    await held;
    await route.continue().catch(() => {});
  });
  return release;
}

/**
 * Presses the tab named `to` in `tabs` while the data is held, and checks that the row stayed: the same nav
 * element, still connected, the pressed link current and focused, its mark under it, and the page's `list`
 * showing skeleton shapes. Then the data comes and the skeleton leaves.
 */
async function staysWhileLoading(page: Page, tabs: Locator, to: RegExp, list: Locator) {
  const nav = await tabs.elementHandle();
  const link = tabs.getByRole('link', { name: to });
  const mark = tabs.locator('.muxui-tabs__motion-underline');
  const markUnder = async () => {
    const [line, tab] = await Promise.all([mark.boundingBox(), link.boundingBox()]);
    return line !== null && tab !== null && line.x + line.width / 2 > tab.x && line.x + line.width / 2 < tab.x + tab.width;
  };
  const release = await holdData(page);
  await link.click();
  await expect(list.locator('.muxui-skeleton__line').first()).toBeVisible();
  await expect(link).toHaveAttribute('aria-current', 'page');
  // An underline row's mark (Mux TabNav): under the pressed tab, whatever the motion on the way.
  if (await mark.count()) await expect.poll(markUnder).toBe(true);
  expect(await nav!.evaluate((node) => node.isConnected)).toBe(true);
  expect(await link.evaluate((node) => node === document.activeElement)).toBe(true);
  release();
  await expect(list.locator('.muxui-skeleton__line')).toHaveCount(0);
  expect(await nav!.evaluate((node) => node.isConnected)).toBe(true);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
}

test('a profile keeps its person, tabs and sort while the next tab loads', async ({ page }) => {
  const seed = seedE1();
  await gotoHydrated(page, `/u/${seed.owner.name}`);
  const main = page.locator('#pb-main main');
  await expect(main.getByRole('region', { name: 'Profile' })).toBeVisible();
  await staysWhileLoading(
    page,
    page.getByRole('navigation', { name: 'Activity' }),
    /^Posts/,
    main.getByRole('region', { name: 'Activity' }),
  );
  await expect(main.getByRole('region', { name: 'Profile' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sort: New' })).toBeVisible();
});

test('the inbox keeps its header and filters while the next filter loads', async ({ page }) => {
  const seed = seedInbox();
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${seed.reader.name}`, seed.password);
  await landed(page, '/');
  await gotoHydrated(page, '/notifications');
  const main = page.locator('#pb-main main.pb-inbox');
  await staysWhileLoading(page, page.getByRole('navigation', { name: 'Filter' }), /^Replies/, main);
  await expect(main.getByRole('heading', { level: 1, name: /Inbox/ })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Mark all read' })).toBeVisible();
});

test('the directory keeps its header, tabs and search while another scope loads', async ({ page }) => {
  await gotoHydrated(page, '/communities');
  const main = page.locator('#pb-main main.dir');
  await staysWhileLoading(page, page.getByRole('navigation', { name: 'Scope' }), /^Local/, main);
  await expect(main.getByRole('heading', { level: 1, name: 'Communities' })).toBeVisible();
  await expect(main.getByRole('search')).toBeVisible();
});

test('the blocks page keeps its tabs while another kind loads', async ({ page }) => {
  const seed = seedE1();
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${seed.viewers[0]}`, seed.password);
  await landed(page, '/');
  await gotoHydrated(page, '/settings/blocks');
  const main = page.locator('#pb-main main');
  await staysWhileLoading(page, page.getByRole('navigation', { name: 'Kinds of block' }), /^Communities/, main);
  await expect(main.getByRole('region', { name: 'Communities' })).toBeVisible();
});

test('a community keeps its header and sort while another sort loads', async ({ page }) => {
  const seed = seedE1();
  await gotoHydrated(page, `/c/${seed.community.name}`);
  const main = page.locator('#pb-main main.cm-page');
  const toolbar = await main.locator('.feed-toolbar').elementHandle();
  const skeleton = main.locator('.cm-posts .muxui-skeleton__line');
  const release = await holdData(page);
  await pickSort(page, 'New');
  await expect(skeleton.first()).toBeVisible();
  // The menu names the sort being loaded, and focus is back on its button.
  await expect(main.getByRole('button', { name: 'Sort: New' })).toBeFocused();
  release();
  await expect(skeleton).toHaveCount(0);
  expect(await toolbar!.evaluate((node) => node.isConnected)).toBe(true);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(main.locator('.cm-hero')).toBeVisible();
});

test('a feed keeps its header, and focus on Sort, when another sort loads quickly', async ({ page }) => {
  // Each data answer is kept as it first comes, and a later identical request gets it again at once, well within the
  // feed's 150 ms wait (pendingInPlace), however busy the server: a quick load. A browser starved of time (a slow CI
  // runner, a development server with many workers) can still take longer than that to draw it, and then the loading
  // host shows as designed; what must never happen is the host showing before the wait is over.
  const answers = new Map<string, { status: number; headers: Record<string, string>; body: Buffer }>();
  await page.route('**/_serverFn/**', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const kept = answers.get(route.request().url());
    if (kept) return route.fulfill(kept);
    const response = await route.fetch();
    answers.set(route.request().url(), { status: response.status(), headers: response.headers(), body: await response.body() });
    await route.fulfill({ response });
  });
  const sort = page.getByRole('button', { name: /^Sort: / });
  const sortByNew = async () => {
    await sort.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitemradio', { name: 'New', exact: true }).press('Enter');
    await page.waitForURL('**/?sort=new');
  };
  // Once to keep the answers, then again on a fresh page.
  await gotoHydrated(page, '/');
  await sortByNew();
  await gotoHydrated(page, '/');
  const heading = await page.locator('#pb-main main').getByRole('heading', { level: 1, name: 'Home' }).elementHandle();
  const trigger = await sort.elementHandle();
  // When Enter is pressed on New, and when the feed's loading host first stands in for it (a busy <main>), if it does.
  // The observer runs just after the change, so it can only see the host later than it came, never earlier.
  await page.evaluate(() => {
    const times = { pressed: Number.NaN, busy: Number.NaN };
    Object.assign(window, { sortTimes: times });
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Enter' && (event.target as Element).closest('[role="menuitemradio"]')) times.pressed = performance.now();
      },
      { capture: true },
    );
    const seen = new MutationObserver(() => {
      if (Number.isNaN(times.busy) && document.querySelector('#pb-main main[aria-busy="true"]')) times.busy = performance.now();
    });
    seen.observe(document.getElementById('pb-main')!, { subtree: true, childList: true, attributes: true });
  });
  await sortByNew();
  await expect(page.getByRole('button', { name: 'Sort: New' })).toBeVisible();
  // The menu hands focus back to its trigger once it has closed.
  await expect.poll(() => trigger!.evaluate((node) => node === document.activeElement)).toBe(true);
  // No loading host, or none before the 150 ms wait (less 10 ms for the timers' rounding): a quick load never shows it.
  const { pressed, busy } = await page.evaluate(() => (window as unknown as { sortTimes: { pressed: number; busy: number } }).sortTimes);
  expect(pressed, 'Enter on New was seen').not.toBeNaN();
  if (!Number.isNaN(busy)) expect(busy - pressed, 'ms from Enter on New to the loading host').toBeGreaterThanOrEqual(140);
  expect(await heading!.evaluate((node) => node.isConnected)).toBe(true);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test("another person's profile, while it loads, never shows the last person's header", async ({ page }) => {
  const seed = seedE1();
  await gotoHydrated(page, `/u/${seed.owner.name}`);
  const main = page.locator('#pb-main main');
  const first = (await main.getByRole('heading', { level: 1 }).textContent()) ?? '';
  expect(first).not.toBe('');
  // Held from before the link is there, so no preload brings the next profile in early.
  const release = await holdData(page);
  await page.evaluate((href) => {
    const link = Object.assign(document.createElement('a'), { href, textContent: 'Next profile' });
    document.getElementById('pb-main')!.prepend(link);
  }, `/u/${seed.viewers[5]}`);
  await page.getByRole('link', { name: 'Next profile' }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${seed.viewers[5]}$`));
  await expect(page.locator('#pb-main main[aria-busy="true"]').getByRole('status')).toHaveText('Loading posts');
  await expect(page.getByRole('heading', { level: 1, name: first })).toHaveCount(0);
  await expect(page.locator('.prof-main')).toHaveCount(0);
  release();
  await expect(main.getByRole('heading', { level: 1 })).toContainText(seed.viewers[5]!);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
