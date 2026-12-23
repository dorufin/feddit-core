import { expect, test } from '@playwright/test';
import { skipWithoutKit } from '../support/kit.ts';
import { galleryStates, stateProblems } from '../support/states.ts';

// The header finder's contents through the shared state helper, in light and dark, under forced colours and reduced
// motion and at a phone's width, whatever brand pack site.brand names.
test.beforeEach(async ({ request }) => skipWithoutKit(request));
test.setTimeout(240_000);

const compositions: Record<string, string[]> = {
  'community-finder': ['rest', 'pending', 'invalid', 'hover', 'focus', 'pressed'],
  'community-finder-empty': ['rest', 'hover', 'focus', 'pressed'],
  'community-finder-none': ['rest', 'hover', 'focus', 'pressed'],
  'community-finder-lookup': ['rest', 'hover', 'focus', 'pressed'],
};

for (const [composition, states] of Object.entries(compositions)) {
  test(`/kit/${composition}: every state, scheme and condition passes`, async ({ browser, baseURL }) => {
    const checks = await galleryStates(browser, baseURL!, `/kit/${composition}`);
    expect([...new Set(checks.map(({ state }) => state))]).toEqual(states);
    expect(checks).toHaveLength(states.length * 2 * 4);
    const problems = stateProblems(checks);
    // The finder is Mux's CommandPalette as it ships (2026-12-12): its field draws no focus mark (the call made for Mux,
    // #486). Every other check holds, reduced motion included since 0.0.2.
    const muxGap = /focus ring missing$/;
    expect(problems.filter((problem) => !muxGap.test(problem))).toEqual([]);
  });
}
