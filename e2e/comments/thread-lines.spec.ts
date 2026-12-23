import { expect, test } from '@playwright/test';
import { skipWithoutKit } from '../support/kit.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The lines from a comment into its replies (comment-thread.css), on the gallery's sample tree: a comment with one reply,
// the last, which has one of its own. What is drawn, and what a press on it does.
test.beforeEach(async ({ request }) => skipWithoutKit(request));

test("a line ends level with its last reply's chevron, and folds from beside the text, also on a new comment", async ({ page }) => {
  await gotoHydrated(page, '/kit/comment-tree');
  const parent = page.locator('[data-kit-state="rest"] li.pb-comment').first();
  const reply = parent.locator('li.pb-comment').first();
  const fold = parent.locator('> .pb-comment__head > .pb-comment__fold');
  await parent.scrollIntoViewIfNeeded();

  const drawn = await reply.evaluate((li) => {
    const head = li.querySelector('.pb-comment__head')!;
    const [turn, past] = [getComputedStyle(head, '::before'), getComputedStyle(li, '::before')];
    const chevron = head.querySelector('svg')!.getBoundingClientRect();
    const line = parseFloat(turn.borderBlockEndWidth);
    return {
      line,
      off: li.getBoundingClientRect().top + parseFloat(turn.height) - line / 2 - (chevron.top + chevron.height / 2),
      past: parseFloat(past.borderInlineStartWidth),
    };
  });
  expect(drawn.line).toBe(2);
  expect(Math.abs(drawn.off)).toBeLessThanOrEqual(0.5);
  expect(drawn.past).toBe(0);

  // The mark the thread puts on a comment that arrived since the last visit, which draws a stripe beside its text.
  await parent.evaluate((li) => li.setAttribute('data-new', 'true'));
  const whole = (await parent.boundingBox())!;
  const text = (await parent.locator('.pb-comment__text').first().boundingBox())!;
  const chevron = (await fold.boundingBox())!;
  const x = chevron.x + chevron.width / 2;
  // Below the last turn nothing is drawn, so nothing folds.
  await page.mouse.click(x, whole.y + whole.height - 8);
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await page.mouse.click(x, text.y + text.height / 2);
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
});
