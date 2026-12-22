import { test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Skips the spec when the server does not serve the component gallery (/kit answers 404
 * unless FEDDIT_CORE_UI_KIT=1; CI's check job sets it). Call it from a beforeEach.
 */
export async function skipWithoutKit(request: APIRequestContext): Promise<void> {
  const response = await request.get('/kit');
  test.skip(response.status() === 404, 'the component gallery needs FEDDIT_CORE_UI_KIT=1 on the server');
}

/**
 * Opens the Sort menu over a list of posts (shell/sort-switch.tsx) and picks `sort`; a Top with periods takes one
 * from its submenu. Mux names a menu by its trigger ("Sort: Hot") and a submenu by its item, so the items are found
 * by their own names.
 */
export async function pickSort(page: Page, sort: 'Hot' | 'New' | 'Old' | 'Top', period?: string) {
  await page.getByRole('button', { name: /^Sort: / }).click();
  const item = page.getByRole('menuitem', { name: sort, exact: true });
  if (!period) return item.click();
  await item.hover();
  await page.getByRole('menuitem', { name: period, exact: true }).click();
}

/** The Card / Compact switch (shell/view-switch.tsx): an icon button named for the view in force. */
export const viewSwitch = (page: Page, view: 'Card' | 'Compact') => page.getByRole('button', { name: `View: ${view}`, exact: true });

/** Opens the switch's menu and picks `view`. */
export async function pickView(page: Page, view: 'Card' | 'Compact', options?: { timeout: number }) {
  await page.getByRole('button', { name: /^View: / }).click(options);
  await page.getByRole('menuitem', { name: view, exact: true }).click(options);
}

/** The display cookie the server reads (packages/core/src/prefs/cookie.ts). */
export const prefsCookie = (density: 'card' | 'compact', scheme: 'system' | 'light' | 'dark') => ({
  name: 'feddit_core_prefs',
  value: `density=${density}&scheme=${scheme}`,
});

/** One of the thread's comment sorts: a link, with `aria-current` on the one shown. */
export const sortBy = (page: Page, name: 'Hot' | 'Top' | 'New' | 'Old') =>
  page.getByRole('navigation', { name: 'Sort comments by' }).getByRole('link', { name, exact: true });
