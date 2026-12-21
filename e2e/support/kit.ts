import { test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Skips the spec when the server does not serve the component gallery (/kit answers 404
 * unless FEDDIT_CORE_UI_KIT=1; CI's check job sets it). Call it from a beforeEach.
 */
export async function skipWithoutKit(request: APIRequestContext): Promise<void> {
  const response = await request.get('/kit');
  test.skip(response.status() === 404, 'the component gallery needs FEDDIT_CORE_UI_KIT=1 on the server');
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
