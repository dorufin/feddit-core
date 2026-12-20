import { expect, test } from '@playwright/test';
import { prefsCookie, skipWithoutKit } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { galleryStates, stateProblems } from '../support/states.ts';

// The feed lane's compositions through the shared state helper, in light and dark, under forced colours and
// reduced motion and at a phone's width: the header's Sort and View menus, a row's Copy link menu and its
// confirmation, the ends of a list that loads by itself (Retry with the next-page link, the pending
// batch, the end line) and Skip past the posts. Every target is held to WCAG's 24px.
test.beforeEach(async ({ request }) => skipWithoutKit(request));
test.setTimeout(240_000);

const compositions: Record<string, { states: string[] }> = {
  'feed-sort-menu': { states: ['rest', 'selected', 'disabled', 'hover', 'focus', 'pressed'] },
  'feed-view-menu': { states: ['rest', 'disabled', 'hover', 'focus', 'pressed'] },
  'feed-row-actions': { states: ['rest', 'selected', 'disabled', 'hover', 'focus', 'pressed'] },
  'feed-retry': { states: ['rest', 'pending', 'hover', 'focus', 'pressed'] },
  'feed-end': { states: ['rest', 'hover', 'focus', 'pressed'] },
  'feed-skip': { states: ['rest', 'disabled', 'hover', 'focus', 'pressed'] },
};

for (const [composition, { states }] of Object.entries(compositions)) {
  test(`/kit/${composition}: every state, scheme and condition passes`, async ({ browser, baseURL }) => {
    const checks = await galleryStates(browser, baseURL!, `/kit/${composition}`);
    expect([...new Set(checks.map(({ state }) => state))]).toEqual(states);
    expect(checks).toHaveLength(states.length * 2 * 4);
    expect(stateProblems(checks)).toEqual([]);
  });
}

test('on a phone Retry is at least a 24px target', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([{ ...prefsCookie('card', 'light'), url: baseURL! }]);
  await gotoHydrated(page, '/kit/feed-retry');
  const box = (await page.locator('[data-kit-state="rest"]').getByRole('button', { name: 'Retry' }).boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
});

test('a menu ticks the choice in force and says so; the pending batch has no status of its own', async ({ page }) => {
  await gotoHydrated(page, '/kit/feed-sort-menu');
  const trigger = page.locator('[data-kit-state="selected"]').getByRole('button', { name: 'Sort: Top, Week' });
  await expect(trigger).toContainText('Top Week');
  await trigger.click();
  await page.getByRole('menuitem', { name: 'Top' }).hover();
  // Mux's Menu has no checked items yet: the one in force is ticked, and "current" is its description.
  await expect(page.getByRole('menuitem', { name: 'Week' })).toHaveAccessibleDescription('current');
  await expect(page.getByRole('menuitem', { name: 'Day' })).toHaveAccessibleDescription('');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await gotoHydrated(page, '/kit/feed-retry');
  await expect(page.locator('[data-kit-state="pending"]').getByRole('status')).toHaveCount(0);
});
