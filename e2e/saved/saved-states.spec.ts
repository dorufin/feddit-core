import { expect, test } from '@playwright/test';
import { skipWithoutKit } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { galleryStates, stateProblems } from '../support/states.ts';

// The saves lane's compositions through the shared state helper, in light and dark, under forced colours
// and reduced motion and at a phone's width: the post page's Save and Saved (saved, pending, refused), a
// Saved row's Unsave, the feed row menu with Save and its form before hydration, and the Saved page's empty
// state and page links. Every target is held to WCAG's 24px; controls keep Mux's sizes at every width.
test.beforeEach(async ({ request }) => skipWithoutKit(request));
test.setTimeout(240_000);

const driven = ['hover', 'focus', 'pressed'];
const compositions: Record<string, { states: string[] }> = {
  'post-save': { states: ['rest', 'selected', 'pending', 'invalid', ...driven] },
  'saved-unsave': { states: ['rest', 'pending', 'invalid', ...driven] },
  'feed-row-save': { states: ['rest', 'selected', 'pending', ...driven] },
  'feed-row-save-form': { states: ['rest', 'selected', ...driven] },
  'saved-empty': { states: ['rest', ...driven] },
  'saved-pages': { states: ['rest', 'selected', ...driven] },
};

for (const [composition, { states }] of Object.entries(compositions)) {
  test(`/kit/${composition}: every state, scheme and condition passes`, async ({ browser, baseURL }) => {
    const checks = await galleryStates(browser, baseURL!, `/kit/${composition}`);
    expect([...new Set(checks.map(({ state }) => state))]).toEqual(states);
    expect(checks).toHaveLength(states.length * 2 * 4);
    expect(stateProblems(checks)).toEqual([]);
  });
}

test('the menu names Save by the post’s state, and its trigger is busy while a save is on its way', async ({ page }) => {
  await gotoHydrated(page, '/kit/feed-row-save');
  const more = (state: string) => page.locator(`[data-kit-state="${state}"]`).getByRole('button', { name: /^More actions for / });
  for (const [state, name, text] of [
    ['rest', 'Save', 'Save'],
    ['selected', 'Saved, Unsave', 'Saved'],
  ] as const) {
    await more(state).click();
    const item = page.getByRole('menuitem', { name, exact: true });
    await expect(item).toHaveText(text);
    await expect(item.locator('.lucide-bookmark')).toHaveAttribute('fill', state === 'selected' ? 'currentColor' : 'none');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
  }
  await expect(more('pending')).toHaveAttribute('aria-busy', 'true');
  await more('pending').click({ force: true });
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('a pending Save is busy and named; a refused one says why in an alert', async ({ page }) => {
  await gotoHydrated(page, '/kit/post-save');
  await expect(page.locator('[data-kit-state="pending"] form')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('[data-kit-state="invalid"]').getByRole('alert')).toHaveText('Not saved. Try again.');
  await expect(page.locator('[data-kit-state="selected"]').getByRole('status')).toHaveText('Saved.');
  await expect(page.locator('[data-kit-state="rest"]').getByRole('button', { name: 'Save', exact: true })).toBeVisible();
});
