import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { signInAdmin } from '../admin/support.ts';
import { expectAccessible, landed, signIn, type Admin } from '../auth/support.ts';
import { pickSort, pickView, prefsCookie, viewSwitch } from '../support/kit.ts';
import { gotoHydrated, recordConsole } from '../support/route-marker.ts';
import { siteHost } from '../support/site-host.ts';

// Lane E1 end to end, on the built server and the lane database: a profile in each state (local,
// remote, bot, deleted, signed out, member, own, blocked, unknown, opted out of search), its
// tabs and sorts, the Block slot with and without JavaScript, and the Edit profile page.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });

type Seed = {
  suffix: string;
  password: string;
  viewers: string[];
  owner: { name: string };
  community: { name: string };
  remote: { name: string; handle: string };
  remoteHost: string;
  bot: { handle: string };
  gone: { name: string };
  private: { name: string };
  posts: { owner: string[] };
};

let seed: Seed;
test.beforeAll(() => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-e1.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  seed = JSON.parse(out) as Seed;
});

async function signedIn(page: Page, name: string) {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${name}`, seed.password);
  await landed(page, '/');
}

async function sameSession(browser: Browser, page: Page, options: { javaScriptEnabled?: boolean; locale?: string } = {}) {
  const context = await browser.newContext({ storageState: await page.context().storageState(), ...options });
  return context.newPage();
}

const profile = (name: string) => `/u/${name}`;
const wide = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };
/** The profile's rail: a complementary landmark beside the person. */
const railOf = (on: Page) => on.getByRole('complementary', { name: 'About this person' });
/** The person at the top of a profile and of its edit page: a region named Profile (the rail beside it is a complementary landmark of its own). */
const personOf = (on: Page) => on.getByRole('region', { name: 'Profile' });
/** The header's More menu, open. */
async function openMenu(on: Page, more = /^More actions for /) {
  await personOf(on).getByRole('button', { name: more }).click();
  await expect(on.getByRole('menu')).toBeVisible();
}
const items = (on: Page) => on.getByRole('menuitem');

test.describe('anyone', () => {
  test('a local profile: card, tabs, posts and comments, and no axe violations', async ({ page }) => {
    const log = recordConsole(page);
    await gotoHydrated(page, profile(seed.owner.name));
    const card = personOf(page);
    await expect(card.getByRole('heading', { level: 1, name: 'Pat Profile' })).toBeVisible();
    await expect(card).toContainText(seed.owner.name);
    await expect(card.locator('strong, b')).toContainText('write');
    // Signed out: the menu alone, with Copy link alone.
    await expect(card.getByRole('button')).toHaveCount(1);
    await openMenu(page);
    await expect(items(page)).toHaveText(['Copy link']);
    await page.keyboard.press('Escape');
    await expect(card.getByRole('link', { name: 'Edit profile' })).toHaveCount(0);

    const tabs = page.getByRole('navigation', { name: 'Activity' });
    await expect(tabs.getByRole('link', { name: /^Overview/ })).toHaveAttribute('aria-current', 'page');
    // The Overview lists comments and posts together.
    const list = page.getByRole('list', { name: 'Posts and comments' });
    await expect(list).toContainText(seed.posts.owner[0]!);
    await expect(list).toContainText('Owner comment 0');
    await expect(list.getByText('Owner adult post')).toHaveCount(0);
    await expectAccessible(page);
    expect(log.hydrationProblems()).toEqual([]);

    await tabs.getByRole('link', { name: /^Posts/ }).click();
    await expect(page).toHaveURL(/tab=posts/);
    for (const title of seed.posts.owner) await expect(page.getByText(title)).toBeVisible();
    await expect(page.getByText('Owner comment 0')).toHaveCount(0);

    await gotoHydrated(page, `${profile(seed.owner.name)}?tab=comments`);
    await expect(page.getByRole('list', { name: 'Posts and comments' }).getByRole('listitem')).toHaveCount(3);
    await expect(page.getByRole('link', { name: 'Reply', exact: true }).first()).toHaveAttribute('href', /\/post\/.+\/comments\/.+/);
  });

  test('the Sort menu has New and Top, keeps the tab, and a bad cursor starts again at the first page', async ({ page }) => {
    await gotoHydrated(page, `${profile(seed.owner.name)}?tab=posts`);
    await page.getByRole('button', { name: 'Sort: New' }).click();
    // No periods, unlike a feed's Top.
    await expect(page.getByRole('menuitem')).toHaveText([/^New/, /^Top/]);
    await page.keyboard.press('Escape');
    await pickSort(page, 'Top');
    await expect(page).toHaveURL(/\?tab=posts&sort=top$/);
    await expect(page.getByRole('button', { name: 'Sort: Top' })).toHaveText('Top');
    await expect(page.getByText(seed.posts.owner[0]!)).toBeVisible();
    await gotoHydrated(page, `${profile(seed.owner.name)}?tab=posts&after=garbage&sort=nonsense`);
    await expect(page.getByText(seed.posts.owner[0]!)).toBeVisible();
  });

  test('a slow tab change shows the rows as shapes in a busy list under the person, then the rows', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoHydrated(page, profile(seed.owner.name));
    // The router's data requests answer past its pending delay (a second), so the loading host shows.
    await page.route('**/_serverFn/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await page
      .getByRole('navigation', { name: 'Activity' })
      .getByRole('link', { name: /^Posts/ })
      .click();
    // The person and the tabs stay (shell/kept-page.ts); the list alone is busy (shell/tabs-stay.spec.ts checks the row).
    const busy = page.locator('#pb-main main .pb-rows[aria-busy="true"]');
    await expect(busy.getByRole('status')).toHaveText('Loading posts');
    await expect(busy.locator('a, button, input')).toHaveCount(0);
    await expect(personOf(page).getByRole('heading', { level: 1, name: 'Pat Profile' })).toBeVisible();
    await expect(busy).toHaveCount(0, { timeout: 10_000 });
    await expect(page).toHaveURL(/tab=posts/);
    await expect(personOf(page).getByRole('heading', { level: 1, name: 'Pat Profile' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'About this person' })).toBeVisible();
  });

  test('works without JavaScript', async ({ browser }) => {
    const plain = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
    await plain.goto(`${profile(seed.owner.name)}?tab=posts`);
    await expect(plain.getByRole('heading', { level: 1, name: 'Pat Profile' })).toBeVisible();
    await expect(plain.getByText(seed.posts.owner[1]!)).toBeVisible();
    // The sort is links there, in place of its menu.
    await expect(plain.getByRole('button', { name: /^(Sort|View): / })).toHaveCount(0);
    await plain.getByRole('navigation', { name: 'Sort' }).getByRole('link', { name: 'Top' }).click();
    await expect(plain).toHaveURL(/\?tab=posts&sort=top$/);
    await plain.context().close();
  });

  test('a community page and a profile have the same Sort and View menus as home, at the start of a community’s row and the end of a profile’s tabs, and a view chosen there stays', async ({
    page,
    context,
  }) => {
    const stored = async () => (await context.cookies()).find(({ name }) => name === 'feddit_core_prefs')?.value;
    const sort = page.getByRole('button', { name: 'Sort: New', exact: true });
    /** A menu's button as drawn: its box, look and words, and its glyph. */
    const look = (menu: Locator) =>
      menu.evaluate((button) => {
        const { width, height } = button.getBoundingClientRect();
        return {
          width,
          height,
          variant: button.dataset.muxuiVariant,
          size: button.dataset.muxuiSize,
          text: button.textContent,
          glyph: button.querySelector('svg')!.innerHTML,
        };
      });
    const looks = async () => ({ sort: await look(sort), view: await look(viewSwitch(page, 'Card')) });
    const home = new Map<number, Awaited<ReturnType<typeof looks>>>();
    // Home folds View into Sort on a narrow phone; a toolbar keeps the two buttons home has on a wider one.
    for (const [width, like] of [
      [320, 600],
      [1280, 1280],
    ] as const) {
      await page.setViewportSize({ width: like, height: 900 });
      await gotoHydrated(page, '/?sort=new');
      home.set(width, await looks());
    }
    for (const [path, toolbar] of [
      [`/c/${seed.community.name}?sort=new`, '.feed-toolbar'],
      [`${profile(seed.owner.name)}?tab=posts`, '.prof-tabs'],
    ] as const) {
      await context.clearCookies({ name: 'feddit_core_prefs' });
      for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await gotoHydrated(page, path);
        expect(await looks(), `${path} at ${width}`).toEqual(home.get(width));
        const end = (box: { x: number; width: number }) => box.x + box.width;
        const bar = (await page.locator(toolbar).boundingBox())!;
        const [sortBox, viewBox] = [(await sort.boundingBox())!, (await viewSwitch(page, 'Card').boundingBox())!];
        if (toolbar === '.feed-toolbar') {
          // The Sort button's glyph is on the posts' edge, and its menu opens from the button's own start.
          expect(Math.abs((await sort.locator('svg').first().boundingBox())!.x - bar.x), `${path} at ${width}`).toBeLessThan(1);
          await sort.click();
          const menu = page.getByRole('menu');
          await expect(menu).toBeVisible();
          expect((await menu.boundingBox())!.x, `${path} at ${width}`).toBeGreaterThanOrEqual(Math.floor(sortBox.x));
          await page.keyboard.press('Escape');
          await expect(menu).toHaveCount(0);
        } else expect(Math.abs(end(viewBox) - end(bar)), `${path} at ${width}`).toBeLessThan(1);
        expect(end(sortBox), `${path} at ${width}`).toBeLessThanOrEqual(viewBox.x);
        expect(sortBox.y).toBe(viewBox.y);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
      await expect(page.getByRole('radiogroup', { name: 'View' })).toHaveCount(0);
      await pickView(page, 'Compact');
      await expect(page.locator('article').first()).toHaveAttribute('data-density', 'compact');
      await expect.poll(stored).toContain('density=compact');
      await page.reload();
      await expect(page.locator('article').first()).toHaveAttribute('data-density', 'compact');
      await expect(viewSwitch(page, 'Compact')).toBeEnabled();
    }
  });

  test('at 320px each toolbar is one line, in English and German', async ({ browser }) => {
    for (const locale of ['en', 'de']) {
      const context = await browser.newContext({ locale, viewport: { width: 320, height: 900 } });
      const page = await context.newPage();
      for (const [path, toolbar] of [
        [`/c/${seed.community.name}?sort=top&period=all`, '.feed-toolbar'],
        [`${profile(seed.owner.name)}?tab=posts&sort=top`, '.prof-tabs > .pb-list-menus'],
      ] as const) {
        await gotoHydrated(page, path);
        const parts = page.locator(toolbar).locator('a, button').filter({ visible: true });
        const boxes = await parts.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON() as DOMRect));
        expect(boxes.length, `${path} ${locale}`).toBeGreaterThanOrEqual(2);
        // One line: every part is beside the others, none under another.
        expect(Math.max(...boxes.map(({ top }) => top)), `${path} ${locale}`).toBeLessThan(Math.min(...boxes.map(({ bottom }) => bottom)));
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      }
      await context.close();
    }
  });

  test('a remote person: beside the aside About has the facts and the bio; where it gives way the bio is in the header and About is a tab', async ({
    page,
  }) => {
    const card = personOf(page);
    const about = railOf(page).getByRole('region', { name: 'About' });
    const tabs = page.getByRole('navigation', { name: 'Activity' }).getByRole('link');
    const menus = page.locator('.prof-tabs > .pb-list-menus');
    const list = page.getByRole('list', { name: 'Posts and comments' }).or(page.getByText('No activity yet.'));
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoHydrated(page, profile(seed.remote.handle));
    await expect(card.getByRole('heading', { level: 1, name: 'Remote Rita' })).toBeVisible();
    await expect(about).toContainText('Hello from elsewhere');
    await expect(about.locator('dt')).toHaveText(['Posts', 'Comments', 'Joined']);
    // The bio stands clear of the numbers above it by twice the gap between their own rows; where it is not drawn, no space is left at the card's foot.
    const below = () =>
      about.locator('.pb-facts--stats').evaluate((numbers) => {
        const panel = numbers.closest('.pb-panel')!;
        const bio = panel.querySelector('.pb-prose')!.getBoundingClientRect();
        const end = bio.height ? bio.top : panel.getBoundingClientRect().bottom - parseFloat(getComputedStyle(panel).paddingBottom);
        return (end - numbers.getBoundingClientRect().bottom) / parseFloat(getComputedStyle(numbers).rowGap);
      });
    expect(await below()).toBeCloseTo(2, 1);
    // Once on the screen; the handle alone names the server.
    await expect(card.getByText('Hello from elsewhere')).toBeHidden();
    await expect(about).not.toContainText(seed.remoteHost);
    await expect(tabs).toHaveText(['Overview', 'Posts', 'Comments']);
    await expectAccessible(page);

    await page.setViewportSize({ width: 900, height: 900 });
    await expect(railOf(page)).toBeHidden();
    await expect(card.getByText('Hello from elsewhere')).toBeVisible();
    await expect(tabs).toHaveText(['Overview', 'Posts', 'Comments', 'About']);
    await tabs.filter({ hasText: 'About' }).click();
    await expect(page).toHaveURL(/\?tab=about$/);
    await expect(tabs.filter({ hasText: 'About' })).toHaveAttribute('aria-current', 'page');
    await expect(about.locator('dt')).toHaveText(['Posts', 'Comments', 'Joined']);
    await expect(about.getByText('Hello from elsewhere')).toBeHidden();
    expect(await below()).toBeCloseTo(0, 1);
    await expect(menus).toBeHidden();
    await expect(list).toBeHidden();
    await expectAccessible(page);

    // The same address beside the aside is Overview, with its menus and its list.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(tabs).toHaveText(['Overview', 'Posts', 'Comments']);
    await expect(tabs.first()).toHaveAttribute('aria-current', 'page');
    await expect(menus).toBeVisible();
    await expect(list).toBeVisible();
  });

  test('from 860 to 1288 the four tabs and both menus share a row, in English and German', async ({ browser }) => {
    for (const locale of ['en', 'de']) {
      const context = await browser.newContext({ locale });
      const page = await context.newPage();
      for (const width of [860, 1288]) {
        await page.setViewportSize({ width, height: 900 });
        await gotoHydrated(page, `${profile(seed.owner.name)}?sort=top`);
        const boxes = await page
          .locator('.prof-tabs')
          .locator('a, button')
          .filter({ visible: true })
          .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON() as DOMRect));
        expect(boxes, `${locale} ${width}`).toHaveLength(6);
        // One line, and none over the next.
        expect(Math.max(...boxes.map(({ top }) => top)), `${locale} ${width}`).toBeLessThan(Math.min(...boxes.map(({ bottom }) => bottom)));
        for (const [index, box] of boxes.slice(1).entries())
          expect(box.left, `${locale} ${width}`).toBeGreaterThanOrEqual(boxes[index]!.right - 1);
      }
      await context.close();
    }
  });

  test('on a phone the tabs, the sort, the density and the page links are at least 24px targets', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // 23 posts: a second page, so Next page shows.
    await gotoHydrated(page, `${profile(reviewSeed().prolific.name)}?tab=posts`);
    // The tabs are two navs, one shown per width (link-tabs.css): only the shown one's links count.
    const controls = page.getByRole('main').locator('.prof-tabs a, .prof-tabs button, .pb-pager a').filter({ visible: true });
    const sides = await controls.evaluateAll((nodes) =>
      nodes.map((node) => Math.round(Math.min(node.getBoundingClientRect().width, node.getBoundingClientRect().height))),
    );
    // Four tabs, the Sort and View menus and Next page.
    expect(sides.length).toBeGreaterThanOrEqual(7);
    expect(sides.filter((side) => side < 24)).toEqual([]);
  });

  test("on a phone a signed-in reader's comment actions are at least 24px targets", async ({ page }) => {
    await signedIn(page, seed.viewers[4]!);
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoHydrated(page, `${profile(seed.owner.name)}?tab=comments`);
    const sides = await page
      .locator('.pb-said')
      .first()
      .locator('.pb-post__meta a, .pb-post__corner button, .pb-post__actions a, .pb-post__actions button')
      .evaluateAll((nodes) =>
        nodes.map((node) => Math.round(Math.min(node.getBoundingClientRect().width, node.getBoundingClientRect().height))),
      );
    // The community, the post, the menu, two arrows, Reply and Share.
    expect(sides.length).toBeGreaterThanOrEqual(7);
    expect(sides.filter((side) => side < 24)).toEqual([]);
  });

  test('a remote display name with directional controls is isolated and cannot reorder the card', async ({ page }) => {
    const bidi = JSON.parse(
      execFileSync('node', ['e2e/profiles/bidi-seed.ts'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
    ) as { handle: string; name: string };
    await gotoHydrated(page, profile(bidi.handle));
    const heading = personOf(page).getByRole('heading', { level: 1 });
    // The override (U+202E) and the isolate (U+2066) are dropped and the name sits in its own <bdi>.
    await expect(heading).toHaveText('Ada evil Admin');
    await expect(heading.locator('bdi')).toHaveText('Ada evil Admin');
    expect(bidi.name).toMatch(/[\u202A-\u202E\u2066-\u2069]/);
  });

  test('a bot account carries the Bot badge', async ({ page }) => {
    await gotoHydrated(page, profile(seed.bot.handle));
    await expect(personOf(page).getByText('Bot', { exact: true })).toBeVisible();
  });

  test('a deleted account says so and has no tabs', async ({ page }) => {
    await gotoHydrated(page, profile(seed.gone.name));
    await expect(page.getByText('This account was deleted.')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Activity' })).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  });

  test('a person who opted out of search is noindex; an ordinary one is not', async ({ page }) => {
    await gotoHydrated(page, profile(seed.private.name));
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    await gotoHydrated(page, profile(seed.owner.name));
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  });

  test('an unknown handle and a community are not profiles', async ({ page }) => {
    // /u/<name> negotiates by Accept; the HTML that falls through federation keeps the router's 404.
    for (const handle of ['nobody_here_zz', seed.community.name, 'nobody@unknown.test']) {
      const response = await page.goto(profile(handle), { waitUntil: 'commit' });
      expect(response?.status(), handle).toBe(404);
      await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
      await expect(page.getByRole('heading', { level: 1, name: 'Page not found' }), handle).toBeVisible();
    }
  });
});

test.describe('signed in', () => {
  test('a member blocks a person from their profile’s menu and unblocks in the header', async ({ page }) => {
    await signedIn(page, seed.viewers[0]!);
    await gotoHydrated(page, profile(seed.owner.name));
    const card = personOf(page);
    await expect(card.getByRole('link', { name: 'Edit profile' })).toHaveCount(0);
    await openMenu(page);
    await expect(items(page)).toHaveText(['Copy link', 'Report', 'Block']);
    await items(page).filter({ hasText: 'Block' }).click();
    await expect(page.getByText('You blocked this person.')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Activity' })).toHaveCount(0);
    // Focus is back on the menu's button, whose Block has gone.
    await expect(card.getByRole('button', { name: /^More actions for / })).toBeFocused();
    await openMenu(page);
    await expect(items(page)).toHaveText(['Copy link', 'Report']);
    await page.keyboard.press('Escape');

    // Reloaded, the notice stays and no activity is read.
    await gotoHydrated(page, profile(seed.owner.name));
    await expect(page.getByText(seed.posts.owner[0]!)).toHaveCount(0);
    // With no tabs, the facts are in the header where the aside gives way.
    await expect(card.getByText('Joined')).toBeVisible();
    await card.getByRole('button', { name: 'Unblock' }).click();
    await expect(page.getByRole('navigation', { name: 'Activity' })).toBeVisible();
    await expect(page.getByText(seed.posts.owner[0]!)).toBeVisible();
    // The button that was pressed has gone: focus is on the menu's.
    await expect(card.getByRole('button', { name: /^More actions for / })).toBeFocused();
    await expectAccessible(page);
    // A member's comment rows, with the action slots in place until they hydrate: they hydrate cleanly.
    const log = recordConsole(page);
    await gotoHydrated(page, `${profile(seed.owner.name)}?tab=comments`);
    await page
      .locator('.pb-said')
      .first()
      .getByRole('button', { name: /^More actions for the comment on / })
      .click();
    await expect(items(page)).toHaveText(['Copy link', 'Report', 'Block']);
    expect(log.hydrationProblems()).toEqual([]);
  });

  test('the Block slot works without JavaScript too', async ({ page, browser }) => {
    await signedIn(page, seed.viewers[1]!);
    const plain = await sameSession(browser, page, { javaScriptEnabled: false });
    await plain.goto(profile(seed.owner.name));
    await personOf(plain).getByRole('button', { name: 'Block' }).click();
    await expect(plain).toHaveURL(new RegExp(`${profile(seed.owner.name)}$`));
    await expect(plain.getByText('You blocked this person.')).toBeVisible();
    await plain.getByRole('button', { name: 'Unblock' }).click();
    await expect(plain.getByText(seed.posts.owner[0]!)).toBeVisible();
    await plain.context().close();
  });

  test('blocking a whole instance shows the instance notice', async ({ page }) => {
    await signedIn(page, seed.viewers[2]!);
    await gotoHydrated(page, '/settings/blocks?tab=instances');
    await page.getByLabel('Block an instance by host').fill(seed.remoteHost);
    await page.getByRole('button', { name: 'Block', exact: true }).click();
    await expect(page.getByRole('status')).toBeVisible();
    await gotoHydrated(page, profile(seed.remote.handle));
    await expect(page.getByText(`You blocked ${seed.remoteHost}`)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Manage blocked instances' })).toBeVisible();
  });

  test("one's own profile offers Edit profile, and Copy link and Settings in the menu", async ({ page }) => {
    await signedIn(page, seed.owner.name);
    await gotoHydrated(page, profile(seed.owner.name));
    const card = personOf(page);
    await expect(card.getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', `${profile(seed.owner.name)}/edit`);
    await expect(card.getByText('You', { exact: true })).toBeVisible();
    await openMenu(page);
    await expect(items(page)).toHaveText(['Copy link', 'Settings']);
    await items(page).filter({ hasText: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings\/account$/);
  });

  test('Edit profile saves the name and the bio, shows the preview, and limits the lengths', async ({ page, browser }) => {
    const log = recordConsole(page);
    await signedIn(page, seed.owner.name);
    await gotoHydrated(page, `${profile(seed.owner.name)}/edit`);
    await expect(page.getByRole('heading', { level: 2, name: 'Edit profile' })).toBeVisible();
    await expectAccessible(page);
    const name = page.getByLabel('Display name');
    await expect(name).toHaveValue('Pat Profile');
    await name.fill('Pat Q. Profile');
    const bio = page.getByRole('textbox', { name: 'Bio' });
    await bio.fill('A **bold** bio');
    await page.getByRole('radio', { name: 'Preview' }).click();
    await expect(page.locator('.pb-prose strong', { hasText: 'bold' })).toBeVisible();
    await page.getByRole('radio', { name: 'Write' }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status')).toContainText('Profile saved.');
    // The person at the top shows the new name once the data reloads.
    await expect(personOf(page).getByRole('heading', { level: 1 })).toHaveText('Pat Q. Profile');
    expect(log.hydrationProblems()).toEqual([]);

    // Over the limit: the counter turns, and Save is off.
    await name.fill('x'.repeat(101));
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await name.fill('Pat Profile');
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeEnabled();

    // Without scripts the form posts natively and comes back with the status in the address.
    const plain = await sameSession(browser, page, { javaScriptEnabled: false });
    await plain.goto(`${profile(seed.owner.name)}/edit`);
    await plain.getByLabel('Display name').fill('Pat Profile');
    await plain.getByRole('textbox', { name: 'Bio' }).fill('I **write** about boats.');
    await plain.getByRole('button', { name: 'Save changes' }).click();
    await expect(plain).toHaveURL(/edit\?saved=true/);
    await expect(plain.getByRole('status')).toContainText('Profile saved.');
    await plain.goto(profile(seed.owner.name));
    await expect(plain.getByRole('heading', { level: 1, name: 'Pat Profile' })).toBeVisible();
    await plain.context().close();
  });

  test("someone else's edit page goes to their profile; signed out goes to sign in", async ({ page, browser }) => {
    await signedIn(page, seed.viewers[3]!);
    await page.goto(`${profile(seed.owner.name)}/edit`);
    await expect(page).toHaveURL(new RegExp(`${profile(seed.owner.name)}$`));
    const anonymous = await browser.newPage();
    await anonymous.goto(`${profile(seed.owner.name)}/edit`);
    await expect(anonymous).toHaveURL(/\/auth\/sign-in/);
    await anonymous.close();
  });

  test('in German, the profile and the edit page have no axe violations', async ({ page, browser }) => {
    await signedIn(page, seed.owner.name);
    const german = await sameSession(browser, page, { locale: 'de-DE' });
    await gotoHydrated(german, profile(seed.owner.name));
    await expect(german.getByRole('navigation', { name: 'Aktivität' })).toBeVisible();
    await expectAccessible(german);
    await gotoHydrated(german, `${profile(seed.owner.name)}/edit`);
    await expect(german.getByRole('heading', { level: 2, name: 'Profil bearbeiten' })).toBeVisible();
    await expectAccessible(german);
    await german.context().close();
  });
});

// The review cases (lane e2, after the Mux restyle), on their own cast (e2e/profiles/seed.ts).
type Review = {
  suffix: string;
  password: string;
  long: { handle: string; name: string; host: string; displayName: string };
  prolific: { name: string; id: string; posts: string[] };
  talker: {
    name: string;
    post: { id: string; title: string };
    replied: { id: string; title: string };
    comments: { reply: string; onPost: string; onOwn: string };
  };
  target: { name: string; id: string };
  banned: { name: string; id: string };
  other: { name: string };
  visitor: { name: string };
  moderator: { name: string };
  admin: Admin;
  community: { name: string };
};

let review: Review;
const reviewSeed = () => {
  review ??= JSON.parse(
    execFileSync('node', ['e2e/profiles/seed.ts'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
  ) as Review;
  return review;
};

/**
 * Nothing in `box` is cut off: no element that hides overflow holds wider content, every handle
 * (its host included) and heading lies inside the box, and the page does not scroll sideways.
 */
async function expectUnclipped(box: Locator) {
  const problems = await box.evaluate((root) => {
    const out: string[] = [];
    const page = document.documentElement;
    if (page.scrollWidth > page.clientWidth) out.push(`the page scrolls sideways (${page.scrollWidth} > ${page.clientWidth})`);
    const edge = root.getBoundingClientRect();
    for (const element of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
      // A visually hidden text (1px, clipped) is meant to hide.
      const hides = ['hidden', 'clip', 'auto', 'scroll'].includes(getComputedStyle(element).overflowX) && element.clientWidth > 1;
      if (hides && element.scrollWidth > element.clientWidth + 1)
        out.push(`${element.className || element.tagName} hides ${element.scrollWidth - element.clientWidth}px`);
    }
    for (const element of root.querySelectorAll('.pb-handle, .pb-handle__host, h1, dd'))
      for (const rect of element.getClientRects())
        if (rect.left < edge.left - 0.5 || rect.right > edge.right + 0.5)
          out.push(`${element.className || element.tagName} "${element.textContent}" runs past the box`);
    return out;
  });
  expect(problems).toEqual([]);
}

test.describe('review cases', () => {
  test.beforeAll(() => {
    reviewSeed();
  });

  for (const width of [320, 400]) {
    test(`at ${width} px a long name, handle and host wrap inside the card`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await gotoHydrated(page, profile(review.long.handle));
      const card = personOf(page);
      await expect(card.getByRole('heading', { level: 1, name: review.long.displayName })).toBeVisible();
      await expect(card).toContainText(`@${review.long.handle}`);
      await expect(card.locator('.pb-handle__host')).toHaveText(`@${review.long.host}`);
      await expectUnclipped(card);
      await page.getByRole('navigation', { name: 'Activity' }).getByRole('link', { name: 'About' }).click();
      await expect(railOf(page).getByText('Joined')).toBeVisible();
      await expectUnclipped(railOf(page));
    });
  }

  test('a person with no activity shows the empty state on every tab, with no page links', async ({ page }) => {
    for (const [tab, text] of [
      ['', 'No activity yet.'],
      ['?tab=posts', 'No posts yet.'],
      ['?tab=comments', 'No comments yet.'],
    ] as const) {
      await gotoHydrated(page, `${profile(review.long.handle)}${tab}`);
      await expect(page.getByText(text, { exact: true })).toBeVisible();
      await expect(page.getByRole('list', { name: 'Posts and comments' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: /^(Next|First) page$/ })).toHaveCount(0);
    }
  });

  test('the page links keep the tab and the sort', async ({ page }) => {
    const items = () => page.getByRole('list', { name: 'Posts and comments' }).locator(':scope > li');
    await gotoHydrated(page, `${profile(review.prolific.name)}?tab=posts&sort=top`);
    await expect(items()).toHaveCount(20);
    await expect(page.getByRole('link', { name: 'First page' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Next page' }).click();
    await expect(page).toHaveURL(/\?tab=posts&sort=top&after=[^&]+$/);
    await expect(items()).toHaveCount(3);
    await expect(page.getByRole('navigation', { name: 'Activity' }).getByRole('link', { name: /^Posts/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('button', { name: 'Sort: Top' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Next page' })).toHaveCount(0);
    await page.getByRole('link', { name: 'First page' }).click();
    await expect(page).toHaveURL(new RegExp(`${profile(review.prolific.name)}\\?tab=posts&sort=top$`));
    await expect(items()).toHaveCount(20);
  });

  test('the edit form marks a display name and a bio past their limits, says why, and Save waits for both', async ({ page, browser }) => {
    await signedIn(page, review.prolific.name);
    await gotoHydrated(page, `${profile(review.prolific.name)}/edit`);
    const name = page.getByLabel('Display name');
    const bio = page.getByRole('textbox', { name: 'Bio' });
    const save = page.getByRole('button', { name: 'Save changes' });
    const counter = (text: string) => page.locator('.prof-count', { hasText: text });

    await name.fill('x'.repeat(100));
    await expect(counter('100 / 100')).not.toHaveAttribute('data-over');
    await expect(name).not.toHaveAttribute('aria-invalid', 'true');
    await expect(save).toBeEnabled();
    await name.fill('x'.repeat(101));
    await expect(counter('101 / 100')).toHaveAttribute('data-over');
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await expect(save).toBeDisabled();
    // The field says why, under itself and in its description; Enter does not post it.
    const nameMessage = 'Display names are at most 100 characters.';
    await expect(page.getByText(nameMessage)).toBeVisible();
    await expect(name).toHaveAccessibleDescription(new RegExp(nameMessage.replace('.', '\\.')));
    await name.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${profile(review.prolific.name)}/edit$`));
    await expect(page.getByText(nameMessage)).toBeVisible();

    await bio.fill('y'.repeat(2_001));
    await expect(counter('2,001 / 2,000')).toHaveAttribute('data-over');
    await expect(bio).toHaveAttribute('aria-invalid', 'true');
    await expect(bio).toHaveAccessibleDescription(/The bio is at most 2,000 characters\./);
    // Both over: bringing the name back is not enough.
    await name.fill('Prolific');
    await expect(page.getByText(nameMessage)).toHaveCount(0);
    await expect(counter('8 / 100')).not.toHaveAttribute('data-over');
    await expect(save).toBeDisabled();
    await bio.fill('y'.repeat(2_000));
    await expect(counter('2,000 / 2,000')).not.toHaveAttribute('data-over');
    await expect(bio).not.toHaveAttribute('aria-invalid', 'true');
    await expect(save).toBeEnabled();
    // Past the limit the counter takes the danger token.
    await bio.fill('y'.repeat(2_001));
    const colours = await counter('2,001 / 2,000').evaluate((over) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--muxui-semantic-feedback-invalid)';
      over.parentElement!.append(probe);
      const wanted = getComputedStyle(probe).color;
      probe.remove();
      return [getComputedStyle(over).color, wanted];
    });
    expect(colours[0]).toBe(colours[1]);

    // The messages follow the page's language.
    const german = await sameSession(browser, page, { locale: 'de-DE' });
    await gotoHydrated(german, `${profile(review.prolific.name)}/edit`);
    await german.getByLabel('Anzeigename').fill('x'.repeat(101));
    await expect(german.getByText('Der Anzeigename darf höchstens 100 Zeichen lang sein.')).toBeVisible();
    await german.getByRole('textbox', { name: 'Über mich' }).fill('y'.repeat(2_001));
    await expect(german.getByText('Die Beschreibung darf höchstens 2.000 Zeichen lang sein.')).toBeVisible();
    await german.context().close();
  });

  test('a comment row names who it answers or says Commented, marks OP, links the post, and Reply opens the comment', async ({
    page,
    baseURL,
  }) => {
    const { talker, visitor } = review;
    const row = (id: string) => page.locator(`#comment-${id}`);
    for (const density of ['card', 'compact'] as const) {
      await page.context().addCookies([{ ...prefsCookie(density, 'system'), url: baseURL! }]);
      await gotoHydrated(page, `${profile(talker.name)}?tab=comments`);
      const reply = row(talker.comments.reply);
      await expect(reply).toContainText(`Replied to@${visitor.name}`);
      await expect(reply.getByRole('link', { name: `@${visitor.name}` })).toHaveAttribute('href', profile(visitor.name));
      await expect(reply.getByRole('link', { name: talker.replied.title })).toHaveAttribute('href', `/post/${talker.replied.id}`);
      await expect(reply.getByText('OP', { exact: true })).toHaveCount(0);
      for (const id of [talker.comments.onPost, talker.comments.onOwn]) {
        await expect(row(id)).toContainText('Commented');
        await expect(row(id)).not.toContainText('Replied to');
      }
      await expect(row(talker.comments.onOwn).getByText('OP', { exact: true })).toBeVisible();
      await expect(reply.getByRole('link', { name: 'Reply', exact: true })).toHaveAttribute(
        'href',
        `/post/${talker.replied.id}/comments/${talker.comments.reply}`,
      );
      // Signed out: the arrows rest, as in a thread, and the menu has Copy link alone.
      await expect(reply.getByRole('button', { name: 'Upvote' })).toBeDisabled();
      await expectAccessible(page);
    }
    // Every row is this person's: a post's leaves the author out.
    await gotoHydrated(page, `${profile(talker.name)}?tab=posts`);
    await expect(page.locator('.pb-post')).toHaveCount(1);
    await expect(page.locator('.pb-post__author')).toHaveCount(0);
  });

  test('a post’s row has the feed’s menu, and Compact shows two whole lines of a comment’s own words', async ({ page }) => {
    await signedIn(page, review.visitor.name);
    await gotoHydrated(page, profile(review.talker.name));
    await page.getByRole('button', { name: `More actions for ${review.talker.post.title}`, exact: true }).click();
    await expect(items(page)).toHaveText(['Save', 'Copy link', 'Report', 'Block']);
    await page.keyboard.press('Escape');
    // Card shows the whole comment, the quote it starts with too. Compact shows two whole lines of the person's own words.
    const comment = page.locator(`#comment-${review.talker.comments.reply}`);
    await expect(comment.locator('blockquote')).toContainText('Quoted');
    await pickView(page, 'Compact');
    await expect(comment.locator('blockquote')).toHaveCount(0);
    const text = comment.locator('.pb-post__body > :last-child');
    await expect(text).toHaveText(new RegExp(`^Reply ${review.suffix}\\. The second paragraph\\. Drop`));
    await expect(text.locator('a')).toHaveCount(0);
    const lines = await text.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(node);
      const shown = [...range.getClientRects()].map(
        (line) => (Math.min(line.bottom, box.bottom) - Math.max(line.top, box.top)) / line.height,
      );
      return { whole: shown.filter((part) => part > 0.95).length, cut: shown.filter((part) => part > 0.05 && part <= 0.95).length };
    });
    expect(lines).toEqual({ whole: 2, cut: 0 });
  });

  test('a moderator sees the community ban, an admin the instance ban, and a visitor neither, in the aside', async ({ page, browser }) => {
    const moderationOf = (on: Page) => railOf(on).getByRole('region', { name: 'Moderation' });

    await page.setViewportSize(wide);
    await signedIn(page, review.visitor.name);
    await gotoHydrated(page, profile(review.prolific.name));
    await expect(page.getByRole('heading', { name: 'Moderation' })).toHaveCount(0);
    await openMenu(page);
    await expect(items(page)).toHaveText(['Copy link', 'Report', 'Block']);

    const moderator = await (await browser.newContext({ viewport: wide })).newPage();
    await signedIn(moderator, review.moderator.name);
    await gotoHydrated(moderator, profile(review.prolific.name));
    // First in the aside, as on a post, so not in the menu; and the forms in place are gone.
    await expect(railOf(moderator).getByRole('heading').first()).toHaveText('Moderation');
    await expect(moderationOf(moderator).getByRole('button', { name: `Ban from !${review.community.name}`, exact: true })).toBeVisible();
    await expect(moderationOf(moderator).getByText(`Ban from ${siteHost()}`, { exact: true })).toHaveCount(0);
    await openMenu(moderator);
    await expect(items(moderator)).toHaveText(['Copy link', 'Report', 'Block']);
    await expect(moderator.getByTestId('profile-moderate')).toHaveCount(0);
    // A browser that cannot tell whether the aside shows (Safari before 17.4) opens the menu all the same, with the tools.
    await moderator.addInitScript(() => Reflect.deleteProperty(Element.prototype, 'checkVisibility'));
    await gotoHydrated(moderator, profile(review.prolific.name));
    await openMenu(moderator);
    await expect(items(moderator)).toHaveText(['Copy link', 'Report', 'Block', `Ban from !${review.community.name}`]);
    await moderator.context().close();

    const admin = await (await browser.newContext({ viewport: wide })).newPage();
    await signInAdmin(admin, review.admin);
    await gotoHydrated(admin, profile(review.prolific.name));
    await expect(moderationOf(admin).getByRole('button', { name: `Ban from ${siteHost()}`, exact: true })).toBeVisible();
    await expect(moderationOf(admin).getByText(/^Ban from !/)).toHaveCount(0);
    await admin.context().close();
  });

  test('at 1440 a moderator bans from the aside, Lift ban takes its place, and lifting it brings Ban back', async ({ page }) => {
    const moderation = railOf(page).getByRole('region', { name: 'Moderation' });
    const ban = moderation.getByRole('button', { name: `Ban from !${review.community.name}`, exact: true });
    const lift = moderation.getByRole('button', { name: `Lift ban in !${review.community.name}`, exact: true });
    await page.setViewportSize(wide);
    await signedIn(page, review.moderator.name);
    await gotoHydrated(page, profile(review.target.name));
    await expect(lift).toHaveCount(0);

    await ban.click();
    const banDialog = page.getByRole('dialog', { name: `Ban @${review.target.name} from !${review.community.name}` });
    await banDialog.getByRole('textbox', { name: 'Reason' }).fill('Rule 2: be kind');
    await banDialog.getByRole('button', { name: 'Ban', exact: true }).click();
    await expect(banDialog).toHaveCount(0);
    // Banned: no Ban for that community any more, and Lift ban beside where it was.
    await expect(lift).toBeVisible();
    await expect(ban).toHaveCount(0);

    await lift.click();
    const liftDialog = page.getByRole('dialog', { name: `Lift the ban on @${review.target.name} in !${review.community.name}` });
    await expect(
      liftDialog.getByText(`@${review.target.name} can post, comment and vote in !${review.community.name} again.`),
    ).toBeVisible();
    // The reason is optional, and there is no length to choose.
    await expect(liftDialog.getByRole('radio')).toHaveCount(0);
    await liftDialog.getByRole('button', { name: 'Lift ban', exact: true }).click();
    await expect(liftDialog).toHaveCount(0);
    await expect(ban).toBeVisible();
    await expect(lift).toHaveCount(0);
  });

  test('a person banned from one community: Ban offers only the other, Lift ban the one', async ({ page }) => {
    const moderation = railOf(page).getByRole('region', { name: 'Moderation' });
    await page.setViewportSize(wide);
    await signedIn(page, review.moderator.name);
    await gotoHydrated(page, profile(review.banned.name));
    await expect(moderation.getByRole('button')).toHaveText([`Ban from !${review.other.name}`, `Lift ban in !${review.community.name}`]);
  });

  test('where the rail gives way (1000, and a phone at 390) the header’s menu has the same, and lifts a ban', async ({ page }) => {
    const more = personOf(page).getByRole('button', { name: /^More actions for / });
    const liftDialog = page.getByRole('dialog', { name: `Lift the ban on @${review.banned.name} in !${review.community.name}` });
    await signedIn(page, review.moderator.name);
    for (const size of [{ width: 1000, height: 800 }, phone]) {
      await page.setViewportSize(size);
      // On the About tab too, whose aside leaves the tools to the menu.
      await gotoHydrated(page, `${profile(review.banned.name)}${size === phone ? '?tab=about' : ''}`);
      await expect(page.getByRole('heading', { name: 'Moderation' })).toBeHidden();
      await openMenu(page);
      await expect(page.getByRole('menu').getByText('Mod tools', { exact: true })).toBeVisible();
      await expect(items(page)).toHaveText([
        'Copy link',
        'Report',
        'Block',
        `Ban from !${review.other.name}`,
        `Lift ban in !${review.community.name}`,
      ]);
      await page.getByRole('menuitem', { name: `Lift ban in !${review.community.name}` }).click();
      await expect(liftDialog).toBeVisible();
      await liftDialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(liftDialog).toHaveCount(0);
      await expect(more).toBeFocused();
    }
  });

  test('the address a card’s Ban or a refusal sets (?modFor) opens the ban, or Lift ban, in its dialog', async ({ page }) => {
    const banDialog = page.getByRole('dialog', { name: `Ban @${review.prolific.name} from !${review.community.name}` });
    const liftDialog = page.getByRole('dialog', { name: `Lift the ban on @${review.banned.name} in !${review.community.name}` });
    const address = (name: string, modFor: string, fragment = '') => `${profile(name)}?${new URLSearchParams({ modFor })}${fragment}`;
    await signedIn(page, review.moderator.name);
    for (const size of [wide, phone]) {
      await page.setViewportSize(size);
      for (const fragment of ['', `#mod-ban-${review.prolific.id}`]) {
        await gotoHydrated(page, address(review.prolific.name, `ban:${review.prolific.id}`, fragment));
        await expect(banDialog).toBeVisible();
        await expect(banDialog.getByRole('button', { name: 'Ban', exact: true })).toBeInViewport();
        await banDialog.getByRole('button', { name: 'Cancel' }).click();
        await expect(banDialog).toHaveCount(0);
        await expect(page).not.toHaveURL(/modFor=/);
      }
      await gotoHydrated(page, address(review.banned.name, `unban:${review.banned.id}`));
      await expect(liftDialog).toBeVisible();
      await liftDialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(liftDialog).toHaveCount(0);
    }
  });

  test('without scripts the header keeps the forms in place, and Lift ban’s address lands on its open form; the aside’s and the menu are not drawn', async ({
    page,
    browser,
  }) => {
    await signedIn(page, review.moderator.name);
    const plain = await sameSession(browser, page, { javaScriptEnabled: false });
    for (const size of [wide, { width: 1000, height: 800 }]) {
      await plain.setViewportSize(size);
      await plain.goto(profile(review.banned.name));
      const inPlace = personOf(plain).getByTestId('profile-moderate');
      await expect(inPlace.getByRole('link', { name: `Ban from !${review.other.name}`, exact: true })).toBeVisible();
      await expect(inPlace.getByRole('link', { name: `Lift ban in !${review.community.name}`, exact: true })).toBeVisible();
      await expect(personOf(plain).getByRole('button', { name: 'Block' })).toBeVisible();
      await expect(personOf(plain).getByRole('link', { name: 'Report' })).toBeVisible();
      // Sent, and not drawn.
      for (const tools of [plain.locator('.mod-rail'), personOf(plain).locator('.pb-save-trigger')]) {
        await expect(tools).toHaveCount(1);
        await expect(tools).toBeHidden();
      }
    }
    // A comment's forms come back to the page of the list it is on, and its menu's button, which needs scripts, is not drawn.
    await plain.goto(`${profile(review.talker.name)}?tab=comments&after=page2`);
    const row = plain.locator(`#comment-${review.talker.comments.reply}`);
    const report = new URL((await row.getByRole('link', { name: 'Report' }).getAttribute('href'))!, plain.url());
    expect(report.searchParams.get('back')).toBe(
      `${profile(review.talker.name)}?tab=comments&after=page2#comment-${review.talker.comments.reply}`,
    );
    await expect(row.locator('.pb-save-trigger')).toBeHidden();
    await plain.goto(`${profile(review.banned.name)}?${new URLSearchParams({ modFor: `unban:${review.banned.id}` })}`);
    const form = plain.locator(`#mod-unban-${review.banned.id}`);
    await expect(form.getByRole('textbox', { name: 'Reason' })).toBeVisible();
    await expect(form.getByRole('button', { name: 'Lift ban', exact: true })).toBeVisible();
    await plain.context().close();
  });
});
