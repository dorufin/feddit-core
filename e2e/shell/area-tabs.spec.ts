import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { freshTotp } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { siteHost } from '../support/site-host.ts';

// The admin pages' and the account settings' tabs (TabColumn, admin-nav option D): a column beside the page on a
// computer; on a phone the area opens on its own page, the tabs as a list, and a tab's page leaves the tabs out
// for a link in its bar up to that list. All of it is links, so it works with scripts off too.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

const root = join(import.meta.dirname, '../..');
const phone = { width: 390, height: 844 };
const desktop = { width: 1280, height: 800 };

let session: BrowserContextOptions['storageState'];
// One sign-in for the file: each spends a one-time code.
test.beforeAll(async ({ browser, baseURL }) => {
  const { password, admin } = JSON.parse(execFileSync('node', ['e2e/shell/seed.ts', 'admin'], { cwd: root, encoding: 'utf8' })) as {
    password: string;
    admin: { name: string; totpSecret: string };
  };
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await gotoHydrated(page, '/auth/password');
  await page.getByLabel('Email or handle').fill(`@${admin.name}`);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(/\/auth\/two-factor/);
  await page.getByRole('textbox', { name: 'Code', exact: true }).fill(await freshTotp(admin.totpSecret));
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.waitForURL((url) => url.pathname === '/');
  session = await context.storageState();
  await context.close();
});

async function open(browser: Browser, baseURL: string | undefined, viewport: typeof phone, javaScriptEnabled = true) {
  const context = await browser.newContext({ storageState: session, viewport, baseURL, javaScriptEnabled });
  return context.newPage();
}

const bar = (page: Page) => page.getByRole('navigation', { name: 'Page' });
const adminTabs = (page: Page) => page.getByRole('navigation', { name: 'Admin sections' });
const settingsTabs = (page: Page) => page.getByRole('navigation', { name: 'Settings' });

test('on a phone, Admin and Settings open on their lists, and a tab links back up to its list', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL, phone);
  await gotoHydrated(page, '/admin');
  await expect(bar(page).getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();
  await expect(adminTabs(page).getByRole('link')).toHaveText([
    'Settings',
    'Pages',
    'Sidebar',
    'Communities',
    'Reports',
    'Bans',
    'Peers',
    'Media',
    'Registration and invites',
    'Sign-in',
    'Custom code',
    'Admins',
  ]);
  // The list is the page: nothing current, and the tabs run the column's width.
  await expect(adminTabs(page).locator('[aria-current="page"]')).toHaveCount(0);
  const [list, column] = await Promise.all([
    adminTabs(page).boundingBox(),
    page
      .locator('#pb-main .pb-tab-column')
      .evaluate((node) => node.getBoundingClientRect().width - 2 * parseFloat(getComputedStyle(node).paddingInlineStart)),
  ]);
  expect(Math.round(list!.width)).toBe(Math.round(column));

  await adminTabs(page).getByRole('link', { name: 'Bans' }).click();
  await page.waitForURL('**/admin/bans');
  await expect(bar(page).getByRole('heading', { level: 1, name: `Banned from ${siteHost()}` })).toBeVisible();
  await expect(adminTabs(page)).toBeHidden();
  // In the bar's start, in place of Back: the link up to the list.
  await expect(bar(page).getByRole('button', { name: 'Back' })).toBeHidden();
  const up = bar(page).getByRole('link', { name: 'Back to Admin' });
  await expect(up).toHaveAttribute('href', '/admin');
  await up.click();
  await page.waitForURL((url) => url.pathname === '/admin');

  // A page under a tab links up to its tab.
  await gotoHydrated(page, '/admin/registration/answers');
  await expect(bar(page).getByRole('link', { name: 'Back to Registration and invites' })).toHaveAttribute('href', '/admin/registration');

  // Settings, the same way; the You page opens both areas on their lists.
  await gotoHydrated(page, '/you');
  await expect(page.getByRole('main').getByRole('link', { name: 'Admin', exact: true })).toHaveAttribute('href', '/admin');
  await page.getByRole('main').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.waitForURL((url) => url.pathname === '/settings');
  await expect(bar(page).getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(settingsTabs(page).getByRole('link', { name: 'Security' })).toBeVisible();
  await settingsTabs(page).getByRole('link', { name: 'Security' }).click();
  await page.waitForURL('**/settings/security');
  await expect(settingsTabs(page)).toBeHidden();
  await expect(bar(page).getByRole('link', { name: 'Back to Settings' })).toHaveAttribute('href', '/settings');
  await page.context().close();
});

test('on a phone with scripts off, the list and the link up still work', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL, phone, false);
  await page.goto('/admin');
  await adminTabs(page).getByRole('link', { name: 'Peers' }).click();
  await page.waitForURL('**/admin/peers');
  await expect(adminTabs(page)).toBeHidden();
  await bar(page).getByRole('link', { name: 'Back to Admin' }).click();
  await page.waitForURL((url) => url.pathname === '/admin');
  await expect(adminTabs(page).getByRole('link', { name: 'Peers' })).toBeVisible();
  await page.context().close();
});

test('on a computer, the tabs stand beside the page and the bar has no link up', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL, desktop);
  await gotoHydrated(page, '/settings/blocks');
  const tabs = settingsTabs(page);
  await expect(tabs.getByRole('link', { name: 'Blocks' })).toHaveAttribute('aria-current', 'page');
  await expect(bar(page).getByRole('link', { name: 'Back to Settings' })).toBeHidden();
  // Beside the page, at its start: the tabs end before the page's content begins.
  const [nav, body] = await Promise.all([tabs.boundingBox(), page.locator('.pb-tab-column__body').boundingBox()]);
  expect(nav!.x + nav!.width).toBeLessThan(body!.x);
  expect(Math.abs(nav!.y - body!.y)).toBeLessThan(2);
  // The list pages are a phone's: here each moves on to its area's first tab.
  await page.goto('/admin');
  await page.waitForURL('**/admin/settings');
  await page.goto('/settings');
  await page.waitForURL('**/settings/account');
  await page.context().close();
});

test('on a computer, the tab column stays in place from one tab to the next, and its mark moves to the new tab', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, desktop);
  // The same nav element before and after a move between two tabs, its selected mark (Mux TabNav's underline)
  // ending on the new tab's line, whatever the motion on the way.
  const stays = async (tabs: Locator, from: string, to: string, path: string) => {
    const nav = await tabs.elementHandle();
    const mark = tabs.locator('.muxui-tabs__motion-underline');
    const on = async (name: string) => {
      const [line, tab] = await Promise.all([mark.boundingBox(), tabs.getByRole('link', { name, exact: true }).boundingBox()]);
      const middle = line!.y + line!.height / 2;
      return middle > tab!.y && middle < tab!.y + tab!.height;
    };
    await expect.poll(() => on(from)).toBe(true);
    await tabs.getByRole('link', { name: to, exact: true }).click();
    await page.waitForURL(`**${path}`);
    await expect(tabs.getByRole('link', { name: to, exact: true })).toHaveAttribute('aria-current', 'page');
    expect(
      await nav!.evaluate(
        (node, label) => node.isConnected && node === document.querySelector(`nav[aria-label="${label}"]`),
        await tabs.getAttribute('aria-label'),
      ),
    ).toBe(true);
    await expect.poll(() => on(to)).toBe(true);
  };
  await gotoHydrated(page, '/admin/settings');
  await stays(adminTabs(page), 'Settings', 'Bans', '/admin/bans');
  await gotoHydrated(page, '/settings/account');
  await stays(settingsTabs(page), 'Account', 'Security', '/settings/security');
  await page.context().close();
});
