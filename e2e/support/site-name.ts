import type { Page } from '@playwright/test';

/**
 * The instance's name as the header's brand link is named (site.name, else the host): what every page title ends with.
 * The link shows the site's logo, or Feddit's.
 */
export async function siteName(page: Page): Promise<string> {
  return ((await page.locator('.pb-brand').getAttribute('aria-label')) ?? '').trim();
}
