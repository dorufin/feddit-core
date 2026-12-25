import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The thread's docked reply on the lane database: a refused reply can be sent again, by Send and by
// Ctrl+Enter, while an empty one is still held back; and moving into the dock by keyboard keeps the
// reader where they are in the thread. A comment is answered in a box under it (comments/replying.spec.ts); on its own page the
// dock answers it.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });

type Seed = {
  password: string;
  suffix: string;
  replier: { name: string };
  posts: { thread: string };
  comments: { first: string; second: string; third: string; chain: string[] };
};

let seed: Seed;
test.beforeAll(() => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-d.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  seed = JSON.parse(out) as Seed;
});

const postUrl = (id: string) => `/post/${id}`;
/** The second comment's own page, where the dock answers it. */
const secondUrl = () => `/post/${seed.posts.thread}/comments/${seed.comments.second}`;

async function signedIn(page: Page) {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${seed.replier.name}`, seed.password);
  await landed(page, '/');
}

test('a refused reply can be sent again, by Send and by Ctrl+Enter; an empty one is still held back', async ({ page }) => {
  await signedIn(page);
  // Every reply this page sends is refused, so nothing is written and each attempt is counted.
  let sent = 0;
  await page.route(`**${postUrl(seed.posts.thread)}/comments`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    sent += 1;
    await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'rate.limited' }) });
  });
  await gotoHydrated(page, postUrl(seed.posts.thread));
  const dock = page.getByRole('form', { name: 'Reply' });
  const field = dock.getByRole('textbox', { name: 'Reply' });
  const send = dock.getByRole('button', { name: 'Reply' });
  const refusal = 'You are commenting too fast. Wait a few minutes and try again.';

  // Closed to a line until it is pressed. Empty, nothing goes: the browser's own check says why, and a blank one is held back too.
  await expect(send).toBeHidden();
  await field.click();
  await send.click();
  await expect(dock.getByRole('alert')).toHaveText('Fill in this field.');
  await field.fill('   ');
  await send.click();
  expect(sent).toBe(0);

  await field.fill(`A reply ${seed.suffix}`);
  await send.click();
  await expect(dock.getByRole('alert')).toHaveText(refusal);
  await expect.poll(() => sent).toBe(1);
  // The refusal marks the field invalid; Send still goes, and so does the shortcut after an edit.
  await send.click();
  await expect.poll(() => sent).toBe(2);
  // While a reply is on its way the dock takes no typing and no second send: wait for the answer.
  await expect(dock).not.toHaveAttribute('aria-busy');
  await field.press('End');
  await field.press('!');
  await field.press('ControlOrMeta+Enter');
  await expect.poll(() => sent).toBe(3);
  await expect(field).toHaveValue(`A reply ${seed.suffix}!`);
  await expect(dock.getByRole('alert')).toHaveText(refusal);

  // An empty draft is still held back while the refusal shows.
  await field.fill('');
  await send.click();
  await field.press('ControlOrMeta+Enter');
  await page.waitForTimeout(200);
  expect(sent).toBe(3);
});

test('moving into the dock by keyboard keeps the reader’s place in the thread, and so does writing in it', async ({ browser, baseURL }) => {
  // A window shorter than the thread, so the dock is stuck to its bottom while the thread runs on below.
  const context = await browser.newContext({ viewport: { width: 1280, height: 480 }, baseURL });
  const page = await context.newPage();
  await signedIn(page);
  await gotoHydrated(page, secondUrl());
  const dock = page.getByRole('form', { name: 'Reply' });
  const field = dock.getByRole('textbox', { name: 'Reply' });
  // Far enough down that the open dock has room to rise over the thread, which still runs on below the window.
  const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  await page.evaluate((to) => scrollTo(0, to), end - 150);
  const y = await page.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(200);

  // By the mouse itself: Playwright's click scrolls a stuck field into view first.
  const box = (await field.boundingBox())!;
  await page.mouse.click(box.x + 40, box.y + box.height / 2);
  await expect(field).toBeFocused();
  await expect(dock).toContainText('Replying to');
  expect(await page.evaluate(() => scrollY)).toBe(y);
  // What is typed leaves the page there too: the caret is in view, where the dock is stuck.
  await page.keyboard.type('Two\n\n- one\n- two\n- three');
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => scrollY)).toBe(y);
  // Out of the field to "Reply to post instead" and back, by keyboard: the page stays.
  await page.keyboard.press('Shift+Tab');
  await expect(dock.getByRole('button', { name: 'Reply to post instead' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(field).toBeFocused();
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => scrollY)).toBe(y);
  await context.close();
});

test('an on-screen keyboard does not cover the open dock: it stands on the keyboard, and the page stays', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, baseURL });
  const page = await context.newPage();
  // A keyboard over the lower part of the window: the visual viewport is its top 508px.
  await page.addInitScript(() => {
    const keyboard = { offsetTop: 0, offsetLeft: 0, height: 508, width: 390, scale: 1, pageTop: 0, pageLeft: 0 };
    Object.assign(keyboard, { addEventListener: () => undefined, removeEventListener: () => undefined });
    Object.defineProperty(window, 'visualViewport', { get: () => keyboard, configurable: true });
  });
  await signedIn(page);
  await gotoHydrated(page, postUrl(seed.posts.thread));
  const dock = page.getByRole('form', { name: 'Reply' });
  await dock.getByRole('textbox', { name: 'Reply' }).tap();
  await expect(dock.getByRole('button', { name: 'Bold' })).toBeVisible();
  await expect.poll(async () => Math.round((await dock.boundingBox())!.y + (await dock.boundingBox())!.height)).toBe(508);
  await context.close();
});

for (const viewport of [
  { width: 1280, height: 560 },
  { width: 390, height: 700 },
])
  test(`on a comment’s own page View comment brings it back, folded or not, and keeps the draft, at ${viewport.width}`, async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ viewport, baseURL });
    const page = await context.newPage();
    await signedIn(page);
    await gotoHydrated(page, secondUrl());
    const dock = page.getByRole('form', { name: 'Reply' });
    const field = dock.getByRole('textbox', { name: 'Reply' });
    const view = dock.getByRole('button', { name: 'View comment' });
    const answered = page.locator(`#comment-${seed.comments.second}`);
    await field.fill('A draft');
    // Once the dock is at rest.
    await expect(dock.locator('.pb-reply__to')).not.toHaveAttribute('style');

    const away = () => page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    const head = answered.locator('> .pb-comment__head');
    /** The page comes to rest with the author line just under the sticky bars (the root's scroll padding), clear of the dock. */
    const inView = async () => {
      await expect(async () => {
        const top = await head.evaluate(
          (el) => el.getBoundingClientRect().top - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
        );
        expect(top).toBeGreaterThanOrEqual(-1);
        expect(top).toBeLessThanOrEqual(16);
      }).toPass({ timeout: 5_000 });
      const box = (await head.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual((await dock.boundingBox())!.y);
      await expect(field).toHaveValue('A draft');
      await expect(view).toBeFocused();
    };

    // Pressed with the caret in the field, by a press that moves no focus itself (a tap in Safari): focus leaves the
    // field all the same, so a phone's keyboard goes.
    await away();
    await expect(field).toBeFocused();
    await view.dispatchEvent('click');
    // Its band is there already: it is the page's own comment.
    await inView();

    const fold = answered.locator('> .pb-comment__head > .pb-comment__fold');
    await fold.click();
    await expect(answered.locator('> .pb-comment__main')).toHaveCount(0);
    await view.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await inView();
    await context.close();
  });

test('a draft over the limit is not sent, after a refusal too: the field says by how much, and once short enough it goes', async ({
  page,
}) => {
  await signedIn(page);
  // Every reply this page sends is refused, so nothing is written and each attempt is counted.
  let sent = 0;
  await page.route(`**${postUrl(seed.posts.thread)}/comments`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    sent += 1;
    await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'rate.limited' }) });
  });
  await gotoHydrated(page, postUrl(seed.posts.thread));
  const dock = page.getByRole('form', { name: 'Reply' });
  const field = dock.getByRole('textbox', { name: 'Reply' });
  const send = dock.getByRole('button', { name: 'Reply' });
  await field.fill(`A reply ${seed.suffix}`);
  await send.click();
  await expect(dock.getByRole('alert')).toHaveText('You are commenting too fast. Wait a few minutes and try again.');
  expect(sent).toBe(1);

  // 10,005 characters, a fern among them that is two UTF-16 units and one character.
  await field.fill(`\u{1F33F}${'a'.repeat(10_004)}`);
  await send.click();
  await expect(dock.getByRole('alert')).toHaveText('5 characters over the limit of 10,000. Shorten the reply to send it.');
  await field.press('ControlOrMeta+Enter');
  await page.waitForTimeout(200);
  expect(sent).toBe(1);
  // The count follows the typing.
  await field.press('End');
  for (let n = 0; n < 4; n += 1) await field.press('Backspace');
  await expect(dock.getByRole('alert')).toHaveText('1 character over the limit of 10,000. Shorten the reply to send it.');
  await field.press('Backspace');
  await expect(dock.getByText(/over the limit/)).toHaveCount(0);
  await send.click();
  await expect.poll(() => sent).toBe(2);
});
