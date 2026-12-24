import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { base32, freshTotp, landed, signIn } from '../auth/support.ts';
import { galleryStates, stateProblems } from '../support/states.ts';
import { skipWithoutKit } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The sidebar's starred communities (f-pins; a pin in the data and the API): first, from A to Z or in the viewer's own
// order, then the rest A to Z; a pending follow marked; each row's star, with and without scripts, its row gliding to
// its new place, focus kept and the change said politely; nothing moving when the page hydrates; targets of at least
// 24px on a phone. Each test seeds its own person (packages/core/src/testing/seed-pins.ts) on the lane database.

type Ref = { id: string; name: string; title: string };
type Seed = {
  password: string;
  name: string;
  suffix: string;
  host: string;
  communities: Record<'ash' | 'birch' | 'cedar' | 'damson' | 'elm' | 'fir' | 'yew', Ref>;
};

const root = join(import.meta.dirname, '../..');
const seedWorld = (): Seed =>
  JSON.parse(execFileSync('node', ['packages/core/src/testing/seed-pins.ts', 'e2e'], { cwd: root, encoding: 'utf8' })) as Seed;
/** The same world with 50 more followed communities that sort first among the unpinned rows (pins-seed.ts). */
const seedMany = (): Seed => JSON.parse(execFileSync('node', ['e2e/shell/pins-seed.ts', 'many'], { cwd: root, encoding: 'utf8' })) as Seed;

/** Starts keeping every text the live region takes, from now on; `said` reads them, empty ones and repeats left out. */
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

/** Keeps the name of every sidebar row that is ever under way, from now on; answers with a reader of them, A to Z. */
async function watchGlides(page: Page) {
  await page.locator('.pb-side').evaluate((nav) => {
    const w = window as Window & { glided?: Set<string> };
    w.glided = new Set();
    new MutationObserver((changes) => {
      for (const { target } of changes)
        if (target instanceof HTMLElement && target.hasAttribute('data-gliding'))
          w.glided!.add(target.querySelector('bdi')?.textContent?.split(' ')[0] ?? '');
    }).observe(nav, { subtree: true, attributeFilter: ['data-gliding'] });
  });
  return () => page.evaluate(() => [...(window as Window & { glided?: Set<string> }).glided!].sort());
}

async function signedIn(
  browser: Browser,
  seed: Seed,
  options: { javaScriptEnabled?: boolean; viewport?: { width: number; height: number }; hasTouch?: boolean } = {},
) {
  // Wide enough for the open sidebar (WIDE_AT), as the pages below are unless a test names its own viewport.
  const wide = { width: 1440, height: 900 };
  const login = await browser.newContext({ viewport: wide });
  const first = await login.newPage();
  await gotoHydrated(first, '/auth/sign-in');
  await signIn(first, `@${seed.name}`, seed.password);
  await landed(first, '/');
  const storageState = await login.storageState();
  await login.close();
  const context = await browser.newContext({ storageState, viewport: wide, ...options });
  return { context, page: await context.newPage() };
}

/** The column sidebar's community rows of this seed, in the order they are drawn. */
const rows = (page: Page, seed: Seed) => page.locator('.pb-side').getByRole('link').filter({ hasText: seed.suffix });
const titles = async (page: Page, seed: Seed) =>
  (await rows(page, seed).locator('bdi').allTextContents()).map((text) => text.replace(` ${seed.suffix}`, ''));
const starOf = (scope: Page | Locator, title: string) => scope.getByRole('button', { name: `Star ${title}`, exact: true });

test.describe('seeded', () => {
  test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

  test('starred communities come first from A to Z, then the rest, each row with its star; pending is marked', async ({ browser }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed);
    await gotoHydrated(page, '/local');
    expect(await titles(page, seed)).toEqual(['Birch', 'Elm', 'Yew', 'Ash', 'Cedar', 'Damson']);
    const side = page.locator('.pb-side');
    for (const title of ['Birch', 'Elm', 'Yew', 'Ash', 'Cedar', 'Damson'])
      await expect(starOf(side, `${title} ${seed.suffix}`)).toHaveAttribute(
        'aria-pressed',
        String(['Birch', 'Elm', 'Yew'].includes(title)),
      );
    // No line between the starred ones and the rest; the sidebar's own lines part its groups.
    const communities = side.locator('.muxui-sidebar__section').filter({ hasText: seed.suffix });
    await expect(communities.locator('li.muxui-sidebar__nav-divider, li[role="separator"]')).toHaveCount(0);
    const yew = rows(page, seed).filter({ hasText: 'Yew' });
    await expect(yew).toContainText('Pending');
    await expect(yew.locator('.pb-nav__avatar--pending')).toHaveCount(1);
    // A community they do not follow is not listed.
    await expect(rows(page, seed).filter({ hasText: 'Fir' })).toHaveCount(0);
    await context.close();
  });

  test('a community’s picture shows in its row, a pending follow’s too, and the initial where there is none', async ({ browser }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed);
    // Elm's picture is this instance's own, Yew's comes through the media proxy (seed-pins.ts): neither host serves it here.
    const body = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#888"/></svg>';
    for (const path of ['**/pins-pictures/**', '**/media/proxy/**'])
      await page.route(path, (route) => route.fulfill({ contentType: 'image/svg+xml', body }));
    await gotoHydrated(page, '/local');
    const picture = (title: string) => rows(page, seed).filter({ hasText: title }).locator('.pb-nav__avatar img');
    await expect(picture('Elm')).toHaveAttribute('src', '/pins-pictures/elm.png');
    await expect(picture('Yew')).toHaveAttribute('src', /^\/media\/proxy\//);
    for (const title of ['Elm', 'Yew'])
      await expect.poll(() => picture(title).evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    await expect(rows(page, seed).filter({ hasText: 'Yew' }).locator('.pb-nav__avatar--pending')).toHaveCount(1);
    await expect(picture('Ash')).toHaveCount(0);
    await expect(rows(page, seed).filter({ hasText: 'Ash' }).locator('.pb-nav__avatar')).toHaveText('A');
    await context.close();
  });

  test('the sidebar draws the same rows in the same places with scripts off and once hydrated', async ({ browser }) => {
    const seed = seedWorld();
    const places = async (javaScriptEnabled: boolean) => {
      const { context, page } = await signedIn(browser, seed, { javaScriptEnabled });
      await page.goto('/local');
      if (javaScriptEnabled) await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
      // From the sidebar's own top: without scripts the frame lists the account pages above the sidebar.
      const boxes = await rows(page, seed).evaluateAll((links) =>
        links.map((link) => Math.round(link.getBoundingClientRect().top - link.closest('nav')!.getBoundingClientRect().top)),
      );
      const list = await titles(page, seed);
      await context.close();
      return { boxes, list };
    };
    const off = await places(false);
    const on = await places(true);
    expect(on.list).toEqual(off.list);
    expect(on.boxes).toEqual(off.boxes);
    // Scripts off, a star is a plain form that comes back to the page.
    const { context, page } = await signedIn(browser, seed, { javaScriptEnabled: false });
    await page.goto('/local');
    const damson = starOf(page.locator('.pb-side'), `Damson ${seed.suffix}`);
    await damson.click();
    await expect(damson).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL('/local');
    expect(await titles(page, seed)).toEqual(['Birch', 'Damson', 'Elm', 'Yew', 'Ash', 'Cedar']);
    await context.close();
  });

  test('a star moves its row among the starred ones and back: it glides, focus stays on the star and the change is said', async ({
    browser,
  }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed);
    await gotoHydrated(page, '/local');
    const side = page.locator('.pb-side');
    const status = side.locator('[aria-live="polite"]').filter({ hasText: /./ });
    const damson = starOf(side, `Damson ${seed.suffix}`);
    const glided = await watchGlides(page);

    await damson.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => titles(page, seed)).toEqual(['Birch', 'Damson', 'Elm', 'Yew', 'Ash', 'Cedar']);
    await expect(damson).toHaveAttribute('aria-pressed', 'true');
    await expect(damson).toBeFocused();
    await expect(status).toHaveText(`Damson ${seed.suffix} starred`);
    // It and the rows it passed; Birch, above its new place, stood still.
    expect(await glided()).toEqual(['Ash', 'Cedar', 'Damson', 'Elm', 'Yew']);
    await expect(side.locator('[data-gliding]')).toHaveCount(0);

    await page.keyboard.press('Space');
    await expect.poll(() => titles(page, seed)).toEqual(['Birch', 'Elm', 'Yew', 'Ash', 'Cedar', 'Damson']);
    await expect(damson).toHaveAttribute('aria-pressed', 'false');
    await expect(damson).toBeFocused();
    await expect(status).toHaveText(`Damson ${seed.suffix} no longer starred`);
    await context.close();
  });

  test('stars pressed one right after the other all take, each pending on its own, and typing meanwhile is left alone', async ({
    browser,
  }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed);
    await gotoHydrated(page, '/communities');
    const side = page.locator('.pb-side');
    const star = (title: string) => starOf(side, `${title} ${seed.suffix}`);
    // The answers wait until both are pressed and the person is typing.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/communities/pins', async (route) => {
      await held;
      await route.continue();
    });
    await star('Damson').click();
    await star('Ash').click();
    for (const title of ['Damson', 'Ash']) await expect(star(title)).toHaveAttribute('aria-disabled', 'true');
    await expect(star('Cedar')).not.toHaveAttribute('aria-disabled');
    const search = page.getByRole('main').getByRole('searchbox');
    await search.click();
    await page.keyboard.type('wood');
    const glided = await watchGlides(page);
    answer();
    await expect.poll(() => titles(page, seed)).toEqual(['Ash', 'Birch', 'Damson', 'Elm', 'Yew', 'Cedar']);
    await expect(side.locator('[aria-live="polite"]')).toHaveText(`Damson ${seed.suffix} starred Ash ${seed.suffix} starred`);
    expect(await glided()).toEqual(expect.arrayContaining(['Ash', 'Damson']));
    await expect(search).toBeFocused();
    await page.keyboard.type('land');
    await expect(search).toHaveValue('woodland');
    await expect(star('Ash')).toHaveAttribute('aria-pressed', 'true');
    await context.close();
  });

  test('recovery codes, shown once, stay on the page as a star is pressed, until Done', async ({ browser }) => {
    test.setTimeout(60_000);
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed);
    await gotoHydrated(page, '/settings/security');
    await page.getByLabel('Confirm your password to start').fill(seed.password);
    await page.getByLabel('Confirm your password to start').press('Enter');
    const key = base32((await page.getByTestId('totp-key').textContent()) ?? '');
    await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
    await page.getByRole('textbox', { name: 'Code', exact: true }).fill(await freshTotp(key));
    await page.getByRole('button', { name: 'Verify and turn on' }).click();
    const codes = page.getByTestId('recovery-codes').locator('li');
    await expect(codes).toHaveCount(10);
    await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
    const shown = await codes.allTextContents();
    const ash = starOf(page.locator('.pb-side'), `Ash ${seed.suffix}`);
    await ash.click();
    await expect(ash).toHaveAttribute('aria-pressed', 'true');
    expect(await codes.allTextContents()).toEqual(shown);
    await page.getByRole('link', { name: 'Done' }).click();
    await expect(codes).toHaveCount(0);
    await context.close();
  });

  test('My order, chosen on the Account settings, shows at once and in the next page as the server draws it', async ({ browser }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed);
    await gotoHydrated(page, '/settings/account');
    const choice = page.getByRole('radiogroup', { name: 'Starred communities' });
    await expect(choice.getByRole('radio', { name: 'A to Z' })).toBeChecked();
    const saved = page.waitForResponse(
      (response) => response.request().method() === 'POST' && new URL(response.url()).pathname.startsWith('/_serverFn/'),
    );
    await choice.getByRole('radio', { name: 'My order' }).click();
    await expect.poll(() => titles(page, seed)).toEqual(['Elm', 'Yew', 'Birch', 'Ash', 'Cedar', 'Damson']);
    await saved;
    // Without scripts the page stays as the server drew it.
    const plain = await browser.newContext({
      storageState: await context.storageState(),
      viewport: page.viewportSize(),
      javaScriptEnabled: false,
    });
    const drawn = await plain.newPage();
    await drawn.goto('/local');
    expect(await titles(drawn, seed)).toEqual(['Elm', 'Yew', 'Birch', 'Ash', 'Cedar', 'Damson']);
    await plain.close();
    await context.close();
  });

  test('a star pressed again after a failure says its own outcome only, never the one before', async ({ browser }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed);
    await gotoHydrated(page, '/local');
    const side = page.locator('.pb-side');
    const live = side.locator('[aria-live="polite"]');
    await starOf(side, `Elm ${seed.suffix}`).click();
    await expect(live).toHaveText(`Elm ${seed.suffix} no longer starred`);

    const ash = starOf(side, `Ash ${seed.suffix}`);
    await page.route('**/communities/pins', (route) => route.fulfill({ status: 500, json: { error: 'generic' } }));
    await ash.click();
    await expect(live).toHaveText('That did not work. Try again.');
    await expect(ash).toHaveAttribute('aria-pressed', 'false');
    // The same failure again is said again.
    await listen(live);
    await ash.click();
    await expect.poll(() => said(page)).toEqual(['That did not work. Try again.']);
    await page.unroute('**/communities/pins');

    await listen(live);
    await ash.click();
    await expect.poll(() => titles(page, seed)).toEqual(['Ash', 'Birch', 'Yew', 'Cedar', 'Damson', 'Elm']);
    await expect(live).toHaveText(`Ash ${seed.suffix} starred`);
    expect(await said(page)).toEqual([`Ash ${seed.suffix} starred`]);
    await context.close();
  });

  test('a row that sorts past the 50 shown once its star is off leaves focus on the row now in its place', async ({ browser }) => {
    const seed = seedMany();
    const { context, page } = await signedIn(browser, seed);
    await gotoHydrated(page, '/local');
    const side = page.locator('.pb-side');
    await starOf(side, `Elm ${seed.suffix}`).click();
    await expect.poll(async () => (await titles(page, seed)).slice(0, 3)).toEqual(['Birch', 'Yew', 'Aa 00']);
    await expect(rows(page, seed).filter({ hasText: 'Elm' })).toHaveCount(0);
    await expect(rows(page, seed).filter({ hasText: 'Yew' })).toBeFocused();
    await expect(side.locator('[aria-live="polite"]')).toHaveText(`Elm ${seed.suffix} no longer starred`);
    await context.close();
  });

  test('on a phone the drawer’s rows have their star, at least a 24px target', async ({ browser }) => {
    const seed = seedWorld();
    const { context, page } = await signedIn(browser, seed, { viewport: { width: 390, height: 844 }, hasTouch: true });
    await gotoHydrated(page, '/local');
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const drawer = page.getByRole('dialog', { name: 'Navigation' });
    const star = starOf(drawer, `Elm ${seed.suffix}`);
    await expect(star).toBeVisible();
    const box = (await star.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
    await context.close();
  });
});

test.describe('gallery', () => {
  test.beforeEach(async ({ request }) => skipWithoutKit(request));
  test.setTimeout(240_000);

  test('/kit/sidebar-pins: open and folded, every scheme and condition passes', async ({ browser, baseURL }) => {
    const checks = await galleryStates(browser, baseURL!, '/kit/sidebar-pins');
    expect([...new Set(checks.map(({ state }) => state))]).toEqual(['rest', 'selected', 'hover', 'focus', 'pressed']);
    // The folded rail never shows at a phone's width (the drawer opens instead, tested above), where Mux sizes
    // a row's action to the rail.
    expect(stateProblems(checks).filter((problem) => !/ phone selected: target /.test(problem))).toEqual([]);
  });
});
