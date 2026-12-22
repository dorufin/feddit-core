import { expect, test, type Locator, type Page } from '@playwright/test';
import { pickView, skipWithoutKit } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The first tap right after the hydration marker, with the CPU slowed 6x (Chrome DevTools
// Protocol), must not be lost: the mux-start spike lost 33 of 288 first clicks on Tabs and
// Table rows. The vote arrows and the density control are Mux ToggleButtons, checked here.
test.beforeEach(({ request }) => skipWithoutKit(request));
test.setTimeout(120_000);

async function throttled(page: Page, rate: number) {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate });
}

const attempts = 8;
/**
 * The time eight cold loads of the gallery take at 6x, each tap with its own 10 s cap. A cold load of /kit at 6x has
 * grown with the gallery to about 11 s on CI (about 5 s in November 2026), and the View menu takes two taps, so an
 * attempt there took about 15 s and eight of them ran past the file's two minutes.
 */
const coldLoads = attempts * 25_000;

test(`the first tap on a vote arrow works at 6x CPU throttling (${attempts} cold loads)`, async ({ browser }) => {
  test.setTimeout(coldLoads);
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await throttled(page, 6);
    await gotoHydrated(page, '/kit');
    const vote = page.getByTestId('kit-vote-column').getByRole('group', { name: 'Vote' });
    await vote.getByRole('button', { name: 'Upvote' }).click({ timeout: 10_000 });
    await expect(vote.getByRole('button', { name: 'Upvote' }), `attempt ${attempt + 1}`).toHaveAttribute('aria-pressed', 'true');
    await expect(vote).toContainText('843');
    await context.close();
  }
});

test('a press on a vote arrow while the page is still hydrating makes exactly one vote', async ({ page }) => {
  // The CPU slowed 20x holds hydration open: the shell marker (React is running and listening)
  // comes about a second before the route marker (the route content is interactive). The press
  // lands in between, on server-rendered arrows, and must count once. The page takes the
  // pointerdown at once but delivers pointerup only after the route has hydrated, and the click
  // returns only then, so it gets the test's time, not a cap of its own: with a 10 s cap it timed
  // out on slow runners while the page was still hydrating.
  // A wide window: a first visit below 1289px (side-state.ts WIDE_AT; Playwright's default is 1280) folds the
  // sidebar from the shell's first effect, and that update hydrates the route content in the same task, so the
  // two markers land together and there is no moment between them to press in.
  await page.setViewportSize({ width: 1440, height: 900 });
  await throttled(page, 20);
  await page.addInitScript(() => {
    document.addEventListener(
      'pointerdown',
      () => {
        const html = document.documentElement;
        Object.assign(window, { pressedDuringHydration: html.dataset.shellHydrated === '1' && html.dataset.hydrated !== '1' });
      },
      { capture: true, once: true },
    );
  });
  await page.goto('/kit', { waitUntil: 'commit' });
  await page.locator('html[data-shell-hydrated="1"]').waitFor({ state: 'attached' });
  const slow = page.getByTestId('kit-vote-slow');
  const up = slow.getByRole('button', { name: 'Upvote' });
  await up.click();
  expect(await page.evaluate(() => (window as { pressedDuringHydration?: boolean }).pressedDuringHydration)).toBe(true);
  await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
  await expect(up).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
  await expect(slow.getByRole('group')).toContainText('6');
  // The saver saw one vote, and no second one follows.
  await expect(page.getByTestId('kit-vote-slow-log')).toHaveText('1', { timeout: 15_000 });
  await page.waitForTimeout(1_000);
  await expect(page.getByTestId('kit-vote-slow-log')).toHaveText('1');
});

test('a vote can be taken back, and a refused vote goes back to what it was', async ({ page }) => {
  await gotoHydrated(page, '/kit');
  const vote = page.getByTestId('kit-vote-column').getByRole('group', { name: 'Vote' });
  await vote.getByRole('button', { name: 'Downvote' }).click();
  await expect(vote).toContainText('841');
  await vote.getByRole('button', { name: 'Upvote' }).click();
  await expect(vote).toContainText('843');
  await vote.getByRole('button', { name: 'Upvote' }).click();
  await expect(vote).toContainText('842');
  await expect(vote.getByRole('button', { name: 'Upvote' })).toHaveAttribute('aria-pressed', 'false');

  // The saver refused the vote: the arrows and the score go back.
  const refused = page.getByTestId('kit-vote-refused').getByRole('group', { name: 'Vote' });
  await refused.getByRole('button', { name: 'Upvote' }).click();
  await expect(refused).toContainText('7');
  await expect(refused.getByRole('button', { name: 'Upvote' })).toHaveAttribute('aria-pressed', 'false');
});

test('votes made while one is being saved are sent one at a time, newest last', async ({ page }) => {
  await gotoHydrated(page, '/kit');
  const slow = page.getByTestId('kit-vote-slow');
  const vote = slow.getByRole('group', { name: 'Vote' });
  // Up, down, up, down in quick succession: the arrows follow every press at once ...
  await vote.getByRole('button', { name: 'Upvote' }).click();
  await vote.getByRole('button', { name: 'Downvote' }).click();
  await vote.getByRole('button', { name: 'Upvote' }).click();
  await vote.getByRole('button', { name: 'Downvote' }).click();
  await expect(vote.getByRole('button', { name: 'Downvote' })).toHaveAttribute('aria-pressed', 'true');
  await expect(vote).toContainText('4');
  // ... and the server sees the first vote, then only the newest, with no request overlapping another.
  await expect(page.getByTestId('kit-vote-slow-log')).toHaveText('1,-1');
  await expect(vote.getByRole('button', { name: 'Downvote' })).toHaveAttribute('aria-pressed', 'true');
  await expect(vote).toContainText('4');
});

test('a refusal that arrives after a newer choice does not undo it', async ({ page }) => {
  await gotoHydrated(page, '/kit');
  const vote = page.getByTestId('kit-vote-slow-refusing').getByRole('group', { name: 'Vote' });
  await vote.getByRole('button', { name: 'Upvote' }).click();
  await vote.getByRole('button', { name: 'Downvote' }).click();
  await expect(page.getByTestId('kit-vote-slow-refusing-log')).toHaveText('1!,-1');
  await expect(vote.getByRole('button', { name: 'Downvote' })).toHaveAttribute('aria-pressed', 'true');
  await expect(vote.getByRole('button', { name: 'Upvote' })).toHaveAttribute('aria-pressed', 'false');
  await expect(vote).toContainText('4');
});

/** The score's roll as it is now: its way, the number it replaced, and what is moving (the number and its ghost). */
const roll = (vote: Locator) =>
  vote.locator('.pb-vote__roll').evaluate((element) => ({
    way: element.getAttribute('data-roll'),
    was: element.getAttribute('data-was'),
    moving: element
      .getAnimations({ subtree: true })
      .map((animation) => (animation as CSSAnimation).animationName)
      .sort(),
    ghost: getComputedStyle(element, '::before').opacity,
  }));

// The score rolls the way the viewer's vote moved it (vote-control.css): never as the page loads, and under
// reduced motion it changes at once, with nothing left over. Animations run at a tenth of their speed here, so
// a busy runner still catches them moving.
for (const reduced of [false, true]) {
  test(`a vote ${reduced ? 'changes the score at once under reduced motion' : 'rolls the score up for more and down for fewer'}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await gotoHydrated(page, '/kit');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.1 });
    const vote = page.getByTestId('kit-vote-column').getByRole('group', { name: 'Vote' });
    const score = vote.locator('.pb-vote__score');
    const moving = reduced ? [] : ['pb-vote-in', 'pb-vote-out'];
    expect(await roll(vote)).toMatchObject({ way: null, was: null, moving: [] });

    await vote.getByRole('button', { name: 'Upvote' }).click();
    // The number it replaced is drawn, not read: the score's text is the new number alone.
    await expect(score).toHaveText('843');
    expect(await roll(vote)).toMatchObject({ way: 'up', was: '842', moving });

    await vote.getByRole('button', { name: 'Downvote' }).click();
    await expect(score).toHaveText('841');
    expect(await roll(vote)).toMatchObject({ way: 'down', was: '843', moving });

    await expect.poll(async () => (await roll(vote)).moving).toEqual([]);
    // Nothing is left over: the mark goes once the roll ends (so showing the score again does not replay it), and
    // under reduced motion the number it replaced is never drawn.
    expect(await roll(vote)).toMatchObject(reduced ? { ghost: '0' } : { way: null, was: null });
  });
}

test(`the first tap on the View menu works at 6x CPU throttling (${attempts} cold loads)`, async ({ browser }) => {
  test.setTimeout(coldLoads);
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await throttled(page, 6);
    await gotoHydrated(page, '/kit');
    await pickView(page, 'Compact', { timeout: 10_000 });
    await expect(page.getByTestId('kit-feed').locator('article').first(), `attempt ${attempt + 1}`).toHaveAttribute(
      'data-density',
      'compact',
    );
    await context.close();
  }
});
