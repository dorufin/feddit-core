import { expect, test } from '@playwright/test';
import { skipWithoutKit } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { galleryStates, stateProblems } from '../support/states.ts';

// The community page's and the directory's compositions (Join in every state, the directory's List and
// Cards, the loading list) through the shared state helper, in light and dark, under
// forced colours and reduced motion and at a phone's width, whatever brand pack site.brand names.
test.beforeEach(async ({ request }) => skipWithoutKit(request));
test.setTimeout(240_000);

const compositions: Record<string, string[]> = {
  'join-button': ['rest', 'selected', 'pending', 'invalid', 'hover', 'focus', 'pressed'],
  'join-button-requested': ['rest', 'pending', 'invalid', 'hover', 'focus', 'pressed'],
  'community-list': ['rest', 'hover', 'focus', 'pressed'],
  'community-cards': ['rest', 'hover', 'focus', 'pressed'],
  'community-skeleton': ['pending'],
};

for (const [composition, states] of Object.entries(compositions)) {
  test(`/kit/${composition}: every state, scheme and condition passes`, async ({ browser, baseURL }) => {
    const checks = await galleryStates(browser, baseURL!, `/kit/${composition}`);
    expect([...new Set(checks.map(({ state }) => state))]).toEqual(states);
    expect(checks).toHaveLength(states.length * 2 * 4);
    expect(stateProblems(checks)).toEqual([]);
  });
}

test('Joined and Pending carry a glyph and say what a press does; a refusal is the button’s description', async ({ page }) => {
  await gotoHydrated(page, '/kit/join-button');
  const joined = page.locator('[data-kit-state="selected"]').getByRole('button');
  await expect(joined).toHaveAccessibleName('Joined, Leave this community');
  await expect(joined.locator('svg')).toHaveCount(1);
  const requested = page.getByRole('button', { name: 'Pending, Cancel the request' });
  await gotoHydrated(page, '/kit/join-button-requested');
  await expect(requested.first()).toBeVisible();
  await expect(requested.first().locator('svg')).toHaveCount(1);
  await gotoHydrated(page, '/kit/join-button');
  const failed = page.locator('[data-kit-state="invalid"]');
  await expect(failed.getByRole('alert')).toHaveText('Something went wrong. Try again.');
  await expect(failed.getByRole('button', { name: 'Join', exact: true })).toHaveAccessibleDescription('Something went wrong. Try again.');
  // Busy, the button keeps its place and says so.
  await expect(page.locator('[data-kit-state="pending"]').getByRole('button')).toHaveAttribute('aria-busy', 'true');
});
