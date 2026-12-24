import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { skipWithoutKit } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { galleryStates, stateProblems } from '../support/states.ts';
import { iconMoves } from '../support/confirm-motion.ts';

// The directory's stars (f-pins; a pin in the data and the API): one before Join on the rows the viewer follows or asked
// to join, and the starred group above the list, in the viewer's own order with Move up and Move down, hydrated (focus kept, the change said
// politely, the sidebar in step) and as plain forms with scripts off. Each test seeds its own person
// (packages/core/src/testing/seed-pins.ts) on the lane database; the gallery pages cover every state.

type Ref = { id: string; name: string; title: string };
type Seed = {
  password: string;
  name: string;
  suffix: string;
  communities: Record<'ash' | 'birch' | 'cedar' | 'damson' | 'elm' | 'fir' | 'yew', Ref>;
};

const seedWorld = (): Seed =>
  JSON.parse(
    execFileSync('node', ['packages/core/src/testing/seed-pins.ts', 'e2e'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
  ) as Seed;

/** The pins world with Oak, a sensitive local community, pinned last, Yew's host blocked here, and Birch out of the directory (e2e/shell/pins-seed.ts). */
const seedGated = (): Seed =>
  JSON.parse(
    execFileSync('node', ['e2e/shell/pins-seed.ts', 'gated'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
  ) as Seed;

/** `starred` is the order chosen on the Account settings (the display cookie): the moves show in the viewer's own. */
async function signedIn(browser: Browser, seed: Seed, javaScriptEnabled = true, starred: 'az' | 'mine' = 'mine') {
  const login = await browser.newContext();
  const first = await login.newPage();
  await gotoHydrated(first, '/auth/sign-in');
  await signIn(first, `@${seed.name}`, seed.password);
  await landed(first, '/');
  const storageState = await login.storageState();
  await login.close();
  const context = await browser.newContext({ storageState, javaScriptEnabled });
  const url = new URL(test.info().project.use.baseURL!).origin;
  await context.addCookies([{ name: 'feddit_core_prefs', value: `density=card&scheme=system&starred=${starred}`, url }]);
  return { context, page: await context.newPage() };
}

/** Starts keeping every text the region takes, from now on; `said` reads them, empty ones and repeats left out. */
const listen = (live: Locator) =>
  live.evaluate((region) => {
    const w = window as Window & { said?: string[] };
    w.said = [];
    new MutationObserver(() => w.said!.push(region.textContent ?? '')).observe(region, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
const said = (page: Page) =>
  page.evaluate(() =>
    ((window as Window & { said?: string[] }).said ?? []).filter((text, index, all) => text !== '' && text !== all[index - 1]),
  );

const group = (page: Page) => page.getByRole('region', { name: 'Starred' });
/** The starred group's titles in order, without the seed's suffix. */
const order = async (page: Page, seed: Seed) =>
  (await group(page).getByRole('list', { name: 'Your starred communities' }).locator('.pb-clist__title').allTextContents()).map((text) =>
    text.replace(` ${seed.suffix}`, ''),
  );
const sidebarOrder = async (page: Page, seed: Seed) =>
  (await page.locator('.pb-side bdi').filter({ hasText: seed.suffix }).allTextContents()).map((text) =>
    text.replace(` ${seed.suffix}`, ''),
  );

test.describe('seeded', () => {
  test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

  test('the star is on followed and pending rows only, and moves a row in the sidebar; from A to Z the group has no moves', async ({
    browser,
  }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed, true, 'az');
    await gotoHydrated(page, '/communities');
    expect(await order(page, seed)).toEqual(['Birch', 'Elm', 'Yew']);
    await expect(group(page).getByRole('button', { name: /^Move / })).toHaveCount(0);
    await gotoHydrated(page, `/communities?q=${seed.suffix}`);
    const list = page.getByRole('main').getByRole('list', { name: 'Communities' });
    const star = (title: string) => list.getByRole('button', { name: `Star ${title} ${seed.suffix}` });
    await expect(star('Elm')).toHaveAttribute('aria-pressed', 'true');
    await expect(star('Damson')).toHaveAttribute('aria-pressed', 'false');
    await expect(star('Fir')).toHaveCount(0);
    // A search hides the group: it is the viewer's own list, not a result.
    await expect(group(page)).toHaveCount(0);

    // Damson sorts last of the others, so its star moves it in the sidebar, up among the starred ones, and back.
    const inSidebar = page.locator('.pb-side').getByRole('button', { name: `Star Damson ${seed.suffix}` });
    await star('Damson').focus();
    await page.keyboard.press('Enter');
    await expect(star('Damson')).toHaveAttribute('aria-pressed', 'true');
    // Once the change shows, the star tilts in once.
    await expect.poll(() => iconMoves(star('Damson'))).toEqual(['pb-confirm-on']);
    await expect(star('Damson')).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: `Damson ${seed.suffix} starred` })).toHaveCount(1);
    await expect.poll(() => sidebarOrder(page, seed)).toEqual(['Birch', 'Damson', 'Elm', 'Yew', 'Ash', 'Cedar']);
    await expect(inSidebar).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.press('Space');
    await expect(star('Damson')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => sidebarOrder(page, seed)).toEqual(['Birch', 'Elm', 'Yew', 'Ash', 'Cedar', 'Damson']);
    await expect(inSidebar).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('status').filter({ hasText: `Damson ${seed.suffix} no longer starred` })).toHaveCount(1);
    await context.close();
  });

  test('the starred group moves a row up and down: focus stays on the button, or hops at an end, and the place is said', async ({
    browser,
  }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed);
    await gotoHydrated(page, '/communities');
    expect(await order(page, seed)).toEqual(['Elm', 'Yew', 'Birch']);
    const button = (name: string) => group(page).getByRole('button', { name: `${name.replace('$', seed.suffix)}` });
    // The page's status, beside the group: it outlives the group's last star.
    const status = page.getByRole('main').getByRole('status').filter({ hasText: seed.suffix });
    await expect(button('Move Elm $ up')).toBeDisabled();
    await expect(button('Move Birch $ down')).toBeDisabled();

    await button('Move Elm $ down').click();
    await expect.poll(() => order(page, seed)).toEqual(['Yew', 'Elm', 'Birch']);
    await expect(button('Move Elm $ down')).toBeFocused();
    await expect(status).toHaveText(`Elm ${seed.suffix}, position 2 of 3`);
    await expect.poll(() => sidebarOrder(page, seed)).toEqual(['Yew', 'Elm', 'Birch', 'Ash', 'Cedar', 'Damson']);

    // At the end Move down disables, so focus goes to Move up.
    await page.keyboard.press('Enter');
    await expect.poll(() => order(page, seed)).toEqual(['Yew', 'Birch', 'Elm']);
    await expect(button('Move Elm $ up')).toBeFocused();
    await expect(status).toHaveText(`Elm ${seed.suffix}, position 3 of 3`);

    // A star taken off in the group: the row leaves it, and focus goes to its star in the list below, or to the
    // group's heading when the community is not on this page of the list.
    await group(page)
      .getByRole('button', { name: `Star Elm ${seed.suffix}` })
      .click();
    await expect.poll(() => order(page, seed)).toEqual(['Yew', 'Birch']);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id ?? ''))
      .toMatch(new RegExp(`^(dir-pin-${seed.communities.elm.id}|.*-title)$`));
    await expect(status).toHaveText(`Elm ${seed.suffix} no longer starred`);
    await context.close();
  });

  test('the last star taken off in the group is still said, and a retry after a failure says its own outcome only', async ({ browser }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed);
    await gotoHydrated(page, '/communities');
    const button = (name: string) => group(page).getByRole('button', { name: name.replace('$', seed.suffix) });
    // The page's own pin status, beside the group (a row's star has one of its own).
    const status = page.locator('main > [role="status"]');
    await button('Move Elm $ down').click();
    await expect(status).toHaveText(`Elm ${seed.suffix}, position 2 of 3`);
    await page.route('**/communities/pins', (route) => route.fulfill({ status: 500, json: { error: 'generic' } }));
    await button('Move Elm $ down').click();
    await expect(group(page).getByRole('alert')).toHaveText('That did not work. Try again.');
    await page.unroute('**/communities/pins');
    await listen(status);
    await button('Move Elm $ down').click();
    await expect.poll(() => order(page, seed)).toEqual(['Yew', 'Birch', 'Elm']);
    await expect(status).toHaveText(`Elm ${seed.suffix}, position 3 of 3`);
    expect(await said(page)).toEqual([`Elm ${seed.suffix}, position 3 of 3`]);

    // The same words twice are said twice: Elm's star off, on again from its own row, off again.
    await page.goto(`/communities?sort=newest`);
    await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
    const row = page
      .getByRole('main')
      .getByRole('list', { name: 'Communities', exact: true })
      .getByRole('button', { name: `Star Elm ${seed.suffix}` });
    await button('Star Elm $').click();
    await expect(status).toHaveText(`Elm ${seed.suffix} no longer starred`);
    await row.click();
    await expect(row).toHaveAttribute('aria-pressed', 'true');
    await listen(status);
    await button('Star Elm $').click();
    await expect.poll(() => said(page)).toEqual([`Elm ${seed.suffix} no longer starred`]);

    // The last two go, and the last one is said too.
    for (const title of ['Yew', 'Birch']) {
      await button(`Star ${title} $`).click();
      await expect(status).toHaveText(`${title} ${seed.suffix} no longer starred`);
    }
    await expect(group(page)).toHaveCount(0);
    await context.close();
  });

  test('the group keeps to the directory’s scope: Local leaves the remote one out and keeps the local ones', async ({ browser }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed);
    await gotoHydrated(page, '/communities?scope=local');
    expect(await order(page, seed)).toEqual(['Elm', 'Birch']);
    await expect(group(page).getByText(seed.communities.yew.name)).toHaveCount(0);
    // A move goes one place in the whole order, the sidebar's, so past a pin the scope hides it would seem to do
    // nothing: with a pin hidden the group offers no moves, and the stars stay.
    await expect(group(page).getByRole('button', { name: /^Move / })).toHaveCount(0);
    await expect(group(page).getByRole('button', { name: `Star Birch ${seed.suffix}` })).toHaveAttribute('aria-pressed', 'true');
    await gotoHydrated(page, '/communities');
    expect(await order(page, seed)).toEqual(['Elm', 'Yew', 'Birch']);
    await expect(group(page).getByRole('button', { name: /^Move / })).toHaveCount(6);
    await context.close();
  });

  // The directory's own rules, applied to the viewer's pins (directory/read.ts, listedPins): a host this server
  // blocks and the age gate hide a pin, as the list hides the community; the directory opt-out does not, as the
  // reader chose the community already. A pin those rules hide takes the group's moves away too, as the scope's does.
  test('the group leaves out one whose host this server blocks, and a sensitive one for a viewer who has not declared 16+', async ({
    browser,
  }) => {
    const seed = seedGated();
    const { context, page } = await signedIn(browser, seed);
    await gotoHydrated(page, '/communities');
    // Birch opted out of the directory and stays.
    expect(await order(page, seed)).toEqual(['Elm', 'Birch']);
    await expect(group(page).getByRole('button', { name: /^Move / })).toHaveCount(0);
    await expect(group(page).getByRole('button', { name: `Star Birch ${seed.suffix}` })).toHaveAttribute('aria-pressed', 'true');
    await context.close();
  });

  test('with scripts off, the star and the moves are plain forms that come back to the page', async ({ browser }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed, false);
    await page.goto('/communities');
    expect(await order(page, seed)).toEqual(['Elm', 'Yew', 'Birch']);
    await group(page)
      .getByRole('button', { name: `Move Birch ${seed.suffix} up` })
      .click();
    await page.waitForURL('/communities');
    expect(await order(page, seed)).toEqual(['Elm', 'Birch', 'Yew']);

    await page.goto(`/communities?q=${seed.suffix}`);
    const damson = page.getByRole('main').getByRole('button', { name: `Star Damson ${seed.suffix}` });
    await damson.click();
    await page.waitForURL(`/communities?q=${seed.suffix}`);
    await expect(damson).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/communities');
    expect(await order(page, seed)).toEqual(['Elm', 'Birch', 'Yew', 'Damson']);
    await context.close();
  });

  test('with scripts off, a move from a stale page goes the way the reader pressed, from the order as it stands', async ({ browser }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed, false);
    const stale = await context.newPage();
    for (const tab of [page, stale]) await tab.goto('/communities');
    const up = (tab: Page, title: string) => group(tab).getByRole('button', { name: `Move ${title} ${seed.suffix} up` });
    await up(page, 'Birch').click();
    await page.waitForURL('/communities');
    expect(await order(page, seed)).toEqual(['Elm', 'Birch', 'Yew']);

    // The stale page still draws Birch last; its Move up takes Birch one place up from where it is now.
    expect(await order(stale, seed)).toEqual(['Elm', 'Yew', 'Birch']);
    await up(stale, 'Birch').click();
    await stale.waitForURL('/communities');
    expect(await order(stale, seed)).toEqual(['Birch', 'Elm', 'Yew']);
    await context.close();
  });
});

test.describe('gallery', () => {
  test.beforeEach(async ({ request }) => skipWithoutKit(request));
  test.setTimeout(240_000);

  const compositions: Record<string, string[]> = {
    'pin-toggle': ['rest', 'selected', 'pending', 'invalid', 'hover', 'focus', 'pressed'],
    'pin-move': ['rest', 'disabled', 'pending', 'hover', 'focus', 'pressed'],
    'pinned-group': ['rest', 'selected', 'hover', 'focus', 'pressed'],
  };
  for (const [composition, states] of Object.entries(compositions)) {
    test(`/kit/${composition}: every state, scheme and condition passes`, async ({ browser, baseURL }) => {
      const checks = await galleryStates(browser, baseURL!, `/kit/${composition}`);
      expect([...new Set(checks.map(({ state }) => state))]).toEqual(states);
      expect(stateProblems(checks)).toEqual([]);
    });
  }

  test('the star says what it is and whether it is on; Move up and Move down name the community', async ({ page }) => {
    await gotoHydrated(page, '/kit/pin-toggle');
    await expect(page.locator('[data-kit-state="rest"]').getByRole('button', { name: 'Star Tide pools' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(page.locator('[data-kit-state="selected"]').getByRole('button', { name: 'Star Tide pools' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-kit-state="invalid"]').getByRole('alert')).toHaveText('That did not work. Try again.');
    await gotoHydrated(page, '/kit/pin-move');
    await expect(page.locator('[data-kit-state="disabled"]').getByRole('button', { name: 'Move Loomwork up' })).toBeDisabled();
    await expect(page.locator('[data-kit-state="pending"]').getByRole('button', { name: 'Move Loomwork down' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
  });
});
