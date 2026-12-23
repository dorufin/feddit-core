import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectAccessibleOnPhone, landed, signIn } from '../auth/support.ts';
import { headedPage } from '../support/headed-page.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The phone (below 860 px): the top bar (the frame's view header: the mark, the finder and Mux UI's
// drawer button, or Back), the bottom bar of five destinations, taps on a touch screen, where focus goes
// when a drawer link, a tab or Back changes the page, and the bars around a page shorter than the screen.
test.use({ viewport: { width: 390, height: 800 }, hasTouch: true });

/** Lets the press that was just sent finish: every handler it starts runs within two frames. */
const settle = (page: Page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

const drawer = (page: Page) => page.getByRole('dialog', { name: 'Navigation' });
const opener = (page: Page) => page.getByRole('button', { name: 'Open navigation' });
const topBar = (page: Page) => page.getByRole('navigation', { name: 'Page', exact: true });
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Sections' });
const focusInPage = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('#pb-main'));

/** A control's box, rounded. */
const size = async (control: Locator) => {
  const box = (await control.boundingBox())!;
  return { width: Math.round(box.width), height: Math.round(box.height) };
};

test('tapping the brand on the home page does not open the drawer', async ({ page }) => {
  await gotoHydrated(page, '/');
  await page.locator('.pb-bar-brand').tap();
  await settle(page);
  await expect(drawer(page)).toHaveCount(0);
  await expect(opener(page)).toHaveAttribute('aria-expanded', 'false');
});

test("the drawer's close row starts with the brand, a link home beside the close button, no taller than the button", async ({ page }) => {
  await gotoHydrated(page, '/local');
  await opener(page).tap();
  const brand = drawer(page).locator('.pb-drawer-brand');
  await expect(brand).toHaveAttribute('href', '/');
  const [mark, close] = [
    (await brand.boundingBox())!,
    (await drawer(page).getByRole('button', { name: 'Close navigation' }).boundingBox())!,
  ];
  expect(Math.abs(mark.y + mark.height / 2 - (close.y + close.height / 2))).toBeLessThan(1);
  expect(mark.x + mark.width).toBeLessThanOrEqual(close.x);
  expect(Math.round(mark.height)).toBeLessThanOrEqual(Math.round(close.height));
});

test('the top bar and the bottom bar are named navigations of targets of at least 24px, the header is gone, and axe passes', async ({
  page,
}) => {
  await gotoHydrated(page, '/');
  // The desktop header gives way: the top bar is the page's own bar, not a second banner.
  await expect(page.getByRole('banner')).toHaveCount(0);
  const bar = topBar(page);
  for (const control of [
    bar.locator('.pb-bar-brand'),
    bar.getByRole('link', { name: 'Find a community' }),
    bar.getByRole('button', { name: 'Open navigation' }),
  ]) {
    await expect(control).toBeVisible();
    const { width, height } = await size(control);
    expect(width).toBeGreaterThanOrEqual(24);
    expect(height).toBeGreaterThanOrEqual(24);
  }
  await expect(bar.getByRole('link', { name: 'Find a community' })).toHaveAttribute('href', '/communities');

  // A visitor's five: their fifth is Sign in. Home is the page shown.
  const links = tabs(page).getByRole('link');
  await expect(links).toHaveCount(5);
  for (const [index, [name, href]] of [
    ['Home', '/'],
    ['Communities', '/communities'],
    ['Create', '/submit'],
    ['Inbox', '/notifications'],
    ['Sign in', '/auth/sign-in'],
  ].entries()) {
    await expect(links.nth(index)).toHaveAccessibleName(name!);
    await expect(links.nth(index)).toHaveAttribute('href', href!);
    const { width, height } = await size(links.nth(index));
    expect(width).toBeGreaterThanOrEqual(24);
    expect(height).toBeGreaterThanOrEqual(24);
  }
  await expect(links.nth(0)).toHaveAttribute('aria-current', 'page');
  await expect(tabs(page).locator('[aria-current]')).toHaveCount(1);
  await expectAccessibleOnPhone(page);
});

test('the bottom bar marks the section a page is in: another feed is under Home, a community under Communities', async ({ page }) => {
  await gotoHydrated(page, '/local');
  await expect(tabs(page).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  await tabs(page).getByRole('link', { name: 'Communities' }).tap();
  await page.waitForURL('**/communities');
  await expect(tabs(page).getByRole('link', { name: 'Communities' })).toHaveAttribute('aria-current', 'page');
  await expect(tabs(page).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current', /.*/);
  // Like a sidebar link, the tab keeps focus: the bar stays where it was.
  await expect(tabs(page).getByRole('link', { name: 'Communities' })).toBeFocused();
});

test('tapping the tab of the page shown puts the page at its top and focus on its first title, without loading it again', async ({
  page,
}) => {
  await gotoHydrated(page, '/');
  // However many posts the lane database holds, the page is several screens long.
  await page.locator('#pb-main main').evaluate((main) => {
    const spacer = document.createElement('div');
    spacer.style.blockSize = '3000px';
    spacer.dataset.testSpacer = '';
    main.append(spacer);
  });
  await page.evaluate(() => window.scrollTo(0, 2000));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
  await tabs(page).getByRole('link', { name: 'Home' }).tap();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  // Not loaded again: the spacer the page was given is still there.
  await expect(page.locator('[data-test-spacer]')).toHaveCount(1);
  const focused = await page.evaluate(() => {
    const active = document.activeElement;
    return active?.matches('.pb-post__title a')
      ? 'title'
      : active?.matches('#pb-main main')
        ? 'main'
        : (active?.outerHTML.slice(0, 80) ?? '');
  });
  const titles = await page.locator('#pb-main main .pb-post__title a').count();
  expect(focused).toBe(titles > 0 ? 'title' : 'main');
});

test("signed in, the bottom bar's fifth is You, the inbox tab says how many are unread, a profile has Back, and the drawer holds the account", async ({
  page,
}) => {
  test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
  const { password, people } = JSON.parse(
    execFileSync('node', ['e2e/shell/seed.ts', 'unread'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
  ) as { password: string; people: [string, string] };
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${people[0]}`, password);
  await landed(page, '/');

  const you = tabs(page).getByRole('link', { name: 'You' });
  await expect(you).toHaveAttribute('href', '/you');
  // The count is spoken ("Inbox 2 unread"); seen, it is a dot on the icon, and the count is in the hidden words alone.
  const inbox = tabs(page).getByRole('link', { name: /^Inbox/ });
  await expect(inbox).toHaveAccessibleName('Inbox 2 unread');
  await expect(inbox.locator('.pb-unread-dot')).toBeVisible();
  await expect(inbox.locator(':scope > :not(.pb-sr)')).toHaveText(['', 'Inbox']);
  await you.tap();
  await page.waitForURL('**/you');
  await expect(you).toHaveAttribute('aria-current', 'page');
  // The viewer's profile is a page under You, not a top destination: its top bar has Back.
  await page.getByRole('main').getByRole('link', { name: 'Profile', exact: true }).tap();
  await page.waitForURL(`**/u/${people[0]}`);
  await expect(topBar(page).getByRole('button', { name: 'Back' })).toBeVisible();
  await settle(page);
  await expect(drawer(page)).toHaveCount(0);

  await opener(page).tap();
  // Nothing folds on a phone: the drawer's section titles are headings, not buttons.
  await expect(drawer(page).locator('.muxui-sidebar__section-toggle')).toHaveCount(0);
  const account = drawer(page).getByRole('link', { name: 'Settings' });
  await expect(account).toBeVisible();
  expect((await size(account)).height).toBeGreaterThanOrEqual(24);
  await expect(drawer(page).getByRole('button', { name: 'Sign out' })).toBeVisible();
  // A signed-in person's Appearance is on the Account settings tab, under Settings: no dark mode switch here.
  await expect(drawer(page).getByRole('button', { name: 'Dark mode' })).toHaveCount(0);
});

test('a drawer link moves focus into the new page, Back then shows in the top bar, and Back with the drawer open closes it', async ({
  page,
}) => {
  await gotoHydrated(page, '/');
  await expect(topBar(page).getByRole('button', { name: 'Back' })).toHaveCount(0);
  await opener(page).click();
  await drawer(page).getByRole('link', { name: 'About', exact: true }).click();
  await page.waitForURL('**/about');
  await expect(drawer(page)).toBeHidden();
  await expect.poll(() => focusInPage(page)).toBe(true);
  await expect(page.locator('#pb-main main')).toBeFocused();
  // In place of the mark, Back: the tab's history has a page of this site before this one.
  const back = topBar(page).getByRole('button', { name: 'Back' });
  await expect(back).toBeVisible();
  // Mux's button at its own size, as on a wide screen.
  expect(await size(back)).toEqual({ width: 36, height: 36 });

  await opener(page).click();
  await expect(drawer(page)).toBeVisible();
  await page.goBack();
  await page.waitForURL((url) => url.pathname === '/');
  await expect(drawer(page)).toBeHidden();
  await expect.poll(() => focusInPage(page)).toBe(true);

  // Back in the bar goes back too.
  await page.goForward();
  await page.waitForURL('**/about');
  await topBar(page).getByRole('button', { name: 'Back' }).tap();
  await page.waitForURL((url) => url.pathname === '/');
});

test('a drawer link to the page shown closes the drawer and puts focus in the page, as does one to another address of it', async ({
  page,
}) => {
  await gotoHydrated(page, '/');
  await opener(page).tap();
  await expect(drawer(page)).toBeVisible();
  await drawer(page).getByRole('link', { name: 'Home', exact: true }).tap();
  await expect(drawer(page)).toBeHidden();
  await expect(opener(page)).toHaveAttribute('aria-expanded', 'false');
  // After the frame in which the drawer's focus scope would hand focus back, it is still in the page.
  await settle(page);
  await expect.poll(() => focusInPage(page)).toBe(true);

  // The same path at another address (a feed's sort): the link loads the feed it names, and the drawer closes.
  await gotoHydrated(page, '/?sort=new');
  await opener(page).tap();
  await drawer(page).getByRole('link', { name: 'Home', exact: true }).tap();
  await page.waitForURL((url) => url.pathname === '/' && url.search === '');
  await expect(drawer(page)).toBeHidden();
  await expect.poll(() => focusInPage(page)).toBe(true);
});

test('at 320px every tab name in the bottom bar stays whole: none breaks inside a word', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await gotoHydrated(page, '/');
  const names = tabs(page).locator('.pb-tabbar__label');
  await expect(names).toHaveCount(5);
  // A name breaks inside a word when one of its words spans two lines: each word is a range of one box.
  const broken = await names.evaluateAll((labels) =>
    labels.flatMap((label) => {
      const text = label.firstChild;
      if (!(text instanceof Text)) return [`${label.textContent}: not plain text`];
      return [...text.data.matchAll(/\S+/g)].flatMap((word) => {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        return range.getClientRects().length === 1 ? [] : [word[0]];
      });
    }),
  );
  expect(broken).toEqual([]);
  // And the bar fits the screen: no tab is pushed past its edge.
  expect(await tabs(page).evaluate((bar) => bar.scrollWidth <= bar.clientWidth)).toBe(true);
});

test('on a page shorter than the screen the top bar starts the page, the bottom bar ends it, and the page fills between', async ({
  page,
}) => {
  await gotoHydrated(page, '/no-such-page');
  const bar = (await topBar(page).boundingBox())!;
  const bottom = (await tabs(page).boundingBox())!;
  const main = (await page.locator('#pb-main main').boundingBox())!;
  expect(Math.round(bar.y)).toBe(0);
  expect(Math.round(bar.height)).toBeGreaterThanOrEqual(24);
  expect(Math.abs(main.y - (bar.y + bar.height))).toBeLessThan(1);
  expect(Math.abs(bottom.y + bottom.height - 800)).toBeLessThan(1);
  expect(main.y + main.height).toBeLessThanOrEqual(bottom.y + 1);
});

test('a bar the page docks at the foot of the window sits above the bottom bar', async ({ page }) => {
  await gotoHydrated(page, '/');
  // The thread's reply bar, as the post page docks it, under a page several screens long.
  await page.locator('#pb-main main').evaluate((main) => {
    const spacer = document.createElement('div');
    spacer.style.blockSize = '3000px';
    const dock = document.createElement('div');
    dock.className = 'pb-reply';
    dock.textContent = 'Reply';
    main.append(spacer, dock);
  });
  const dock = (await page.locator('.pb-reply').boundingBox())!;
  const bar = (await tabs(page).boundingBox())!;
  expect(Math.abs(dock.y + dock.height - bar.y)).toBeLessThan(1);
});

test('a long page name in the top bar is cut short beside the mark, the finder and the menu, never over them', async ({ page }) => {
  const path = await headedPage(page.request);
  await gotoHydrated(page, path);
  await page.locator('#pb-main main').evaluate((main) => {
    const spacer = document.createElement('div');
    spacer.style.blockSize = '3000px';
    main.append(spacer);
  });
  await page.evaluate(() => window.scrollTo(0, 1000));
  const title = topBar(page).locator('.pb-vh__title');
  await expect(title).not.toHaveAttribute('data-quiet', /.*/);
  await title.locator('.muxui-text').evaluate((name) => (name.textContent = 'A page name long enough to need far more than the bar has'));
  const parts = await topBar(page).evaluate((bar) => {
    const box = (selector: string) => bar.querySelector(selector)!.getBoundingClientRect();
    const name = bar.querySelector<HTMLElement>('.pb-vh__title .muxui-text')!;
    return {
      leading: box('.pb-vh__leading'),
      title: box('.pb-vh__title'),
      trailing: box('.pb-vh__trailing'),
      cut: name.scrollWidth > name.clientWidth,
    };
  });
  expect(parts.leading.right).toBeLessThanOrEqual(parts.title.left);
  expect(parts.title.right).toBeLessThanOrEqual(parts.trailing.left);
  expect(parts.cut).toBe(true);
});
