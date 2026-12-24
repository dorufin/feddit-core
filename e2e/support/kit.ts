import { test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Skips the spec when the server does not serve the component gallery (/kit answers 404
 * unless FEDDIT_CORE_UI_KIT=1; CI's check job sets it). Call it from a beforeEach.
 */
export async function skipWithoutKit(request: APIRequestContext): Promise<void> {
  const response = await request.get('/kit');
  test.skip(response.status() === 404, 'the component gallery needs FEDDIT_CORE_UI_KIT=1 on the server');
}

/** The Sort menu's button (shell/sort-switch.tsx), named for the sort in force. */
export const sortedBy = (page: Page, sort: 'Hot' | 'New' | 'Old' | 'Top') =>
  page.getByRole('button', { name: `Sort: ${sort}`, exact: true });

/**
 * Opens the Sort menu over a list of posts or a thread and picks `sort`; a Top with periods takes one
 * from its submenu. Mux names a menu by its trigger ("Sort: Hot") and a submenu by its item, so the items are found
 * by their own names.
 */
export async function pickSort(page: Page, sort: 'Hot' | 'New' | 'Old' | 'Top', period?: string) {
  await page.getByRole('button', { name: /^Sort: / }).click();
  // The item that opens a submenu is no choice itself, so it is a plain item.
  if (!period) return page.getByRole('menuitemradio', { name: sort, exact: true }).click();
  await page.getByRole('menuitem', { name: sort, exact: true }).hover();
  await page.getByRole('menuitemradio', { name: period, exact: true }).click();
}

/** The Card / Compact switch (shell/view-switch.tsx): an icon button named for the view in force. */
export const viewSwitch = (page: Page, view: 'Card' | 'Compact') => page.getByRole('button', { name: `View: ${view}`, exact: true });

/** Opens the switch's menu and picks `view`. */
export async function pickView(page: Page, view: 'Card' | 'Compact', options?: { timeout: number }) {
  await page.getByRole('button', { name: /^View: / }).click(options);
  await page.getByRole('menuitemradio', { name: view, exact: true }).click(options);
}

/** The display cookie the server reads (packages/core/src/prefs/cookie.ts). */
export const prefsCookie = (density: 'card' | 'compact', scheme: 'system' | 'light' | 'dark') => ({
  name: 'feddit_core_prefs',
  value: `density=${density}&scheme=${scheme}`,
});
