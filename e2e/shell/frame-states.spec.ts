import { expect, test } from '@playwright/test';
import { skipWithoutKit } from '../support/kit.ts';
import { galleryStates, stateProblems } from '../support/states.ts';

// The frame's compositions on their gallery state pages (packages/web/src/routes/kit/-states.tsx), through the shared
// state helper: every state in light and dark, under forced colours and reduced motion and at a phone's width, every
// target held to WCAG's 24px. The view header and the bottom bar are the phone's bars; the edge toggle and the
// sidebar are desktop controls (a phone has the drawer instead).
test.beforeEach(async ({ request }) => skipWithoutKit(request));
test.setTimeout(180_000);

const compositions = {
  'view-header': { states: ['rest', 'hover', 'focus', 'pressed'] },
  'bottom-tab-bar': { states: ['rest', 'selected', 'hover', 'focus', 'pressed'] },
  'edge-toggle': { states: ['rest', 'selected', 'hover', 'focus', 'pressed'] },
  // Open and folded, with a pinned row's own action, the divider after the pins and the folded rail's foot menu.
  sidebar: { states: ['rest', 'selected', 'hover', 'focus', 'pressed'] },
};

for (const [composition, { states }] of Object.entries(compositions)) {
  test(`/kit/${composition}: every state, scheme and condition passes`, async ({ browser, baseURL }) => {
    const checks = await galleryStates(browser, baseURL!, `/kit/${composition}`);
    expect([...new Set(checks.map(({ state }) => state))]).toEqual(states);
    expect(checks).toHaveLength(states.length * 2 * 4);
    expect(stateProblems(checks)).toEqual([]);
  });
}
