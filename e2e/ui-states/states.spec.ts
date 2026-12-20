import { expect, test } from '@playwright/test';
import { skipWithoutKit } from '../support/kit.ts';
import { galleryStates, stateProblems } from '../support/states.ts';

// The shared state helper (e2e/support/states.ts) proved on two gallery state pages: every state each shows or is
// driven into, in light and dark, under forced colours and reduced motion and at a phone's width, through axe,
// text, icon and focus ring contrast, motion and target size.
test.beforeEach(async ({ request }) => skipWithoutKit(request));
test.setTimeout(180_000);

const compositions = {
  button: ['rest', 'disabled', 'pending', 'hover', 'focus', 'pressed'],
  'vote-control': ['rest', 'selected', 'disabled', 'hover', 'focus', 'pressed'],
};

for (const [composition, states] of Object.entries(compositions)) {
  test(`/kit/${composition}: every state, scheme and condition passes`, async ({ browser, baseURL }) => {
    const checks = await galleryStates(browser, baseURL!, `/kit/${composition}`);
    expect([...new Set(checks.map(({ state }) => state))]).toEqual(states);
    expect(checks).toHaveLength(states.length * 2 * 4);
    expect(stateProblems(checks)).toEqual([]);
  });
}
