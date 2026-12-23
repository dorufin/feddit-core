import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { asidePanel } from '../support/aside-panel.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The aside is one panel on every page: it touches the header, and a line edge to edge stands between two sections,
// with as much space above it as below (rail-panel.css, shell.css). The site banner's case is banner-width.serial.spec.ts's.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

type Seed = {
  password: string;
  mod: { name: string };
  owner: { name: string };
  community: { name: string };
  remoteCommunity: { handle: string };
  posts: { friend: string };
};
let seed: Seed;
test.beforeAll(() => {
  seed = JSON.parse(
    execFileSync('node', ['packages/core/src/testing/seed-e1.ts', 'e2e'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
  ) as Seed;
});

test('the aside touches the header, and its sections stand evenly about the lines between them', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${seed.mod.name}`, seed.password);
  await landed(page, '/');
  for (const [path, sections] of [
    [`/post/${seed.posts.friend}`, [seed.community.name, 'Moderation', 'In this thread', 'Moderators']],
    [`/c/${seed.community.name}`, ['About this community', 'No description yet.', 'Moderation', 'Rules', 'Moderators']],
    [
      `/c/${seed.remoteCommunity.handle}`,
      ['About this community', 'No description yet.', 'Rules', 'Moderators', 'Modlog for this community'],
    ],
    [`/u/${seed.owner.name}`, ['About this user', 'Moderation']],
    ['/modlog', ['Community', 'Action']],
    ['/communities', ['The directory']],
  ] as const)
    for (const width of [1440, 1289]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoHydrated(page, path);
      const aside = await asidePanel(page);
      const at = `${path} at ${width}`;
      expect(aside.sections, at).toEqual(sections);
      expect(aside.gap, at).toBeCloseTo(0, 1);
      expect(aside.top, at).toBe(0);
      for (const [index, { line, above, below, whole }] of aside.lines.entries()) {
        const which = `${at}, above ${sections[index + 1]}`;
        expect([line, whole], which).toEqual([1, true]);
        // Mux's medium inset either side, give or take half a pixel for where a line of text falls.
        expect(Math.abs(above - 16), `${which}: ${above}`).toBeLessThanOrEqual(0.5);
        expect(Math.abs(below - 16), `${which}: ${below}`).toBeLessThanOrEqual(0.5);
      }
    }
});
