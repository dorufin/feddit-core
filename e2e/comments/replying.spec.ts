import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type BrowserContextOptions, type Page } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { pickSort } from '../support/kit.ts';
import { gotoHydrated, recordConsole } from '../support/route-marker.ts';
import { replyTo } from './reply-box.ts';

// Replying to a comment in a box under it, on the lane database: one box at a time and no text lost, a refusal, where the
// reply lands, folds, a phone with its keyboard up, and without scripts. The editor in the box is editor.spec.ts's.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

type Seed = {
  password: string;
  suffix: string;
  replier: { name: string };
  author: { name: string };
  posts: { thread: string; locked: string };
  comments: { first: string; firstReply: string; second: string; third: string; chain: string[] };
};

test.describe.configure({ mode: 'parallel' });

// A thread of its own for each test: they post into it.
let seed: Seed;
test.beforeEach(() => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-d.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  seed = JSON.parse(out) as Seed;
});

const row = (page: Page, id: string) => page.locator(`#comment-${id}`);
const fold = (page: Page, id: string) => row(page, id).locator('> .pb-comment__head > .pb-comment__fold');
const dock = (page: Page) => page.locator('.th-thread > .pb-reply');
const boxes = (page: Page) => page.locator('.pb-comment-box');
const topOf = (page: Page, id: string) => row(page, id).evaluate((el) => el.getBoundingClientRect().top);
const still = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.getAnimations().filter((one) => one.playState === 'running').length)).toBe(0);

/** The page's next loads, with a new reply in them, wait until what this returns is called. */
async function holdReload(page: Page) {
  let release!: () => void;
  const released = new Promise<void>((done) => (release = done));
  await page.route('**/_serverFn/**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET' && decodeURIComponent(request.url()).includes(seed.posts.thread)) await released;
    await route.fallback();
  });
  return release;
}

async function openThread(page: Page, name = seed.replier.name, path = `/post/${seed.posts.thread}`) {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${name}`, seed.password);
  await landed(page, '/');
  await gotoHydrated(page, path);
}

test('one box at a time, the docked bar gone meanwhile, and every text kept until it is sent', async ({ page }) => {
  await openThread(page);
  const { first, second, third } = seed.comments;
  await dock(page).getByRole('textbox').fill('For the post');
  const [one, two] = [replyTo(page, second), replyTo(page, first)];

  await one.button.click();
  await expect(one.field).toBeFocused();
  await expect(one.field).toHaveAccessibleName(`Reply to ${seed.author.name}`);
  await expect(one.field).toHaveAttribute('placeholder', `Reply to ${seed.author.name}`);
  await expect(one.button).toHaveAttribute('aria-expanded', 'true');
  await expect(dock(page)).toBeHidden();
  await one.field.fill('To the second');

  // Another comment's Reply: that comment stays where it is seen, though the box above or below it goes.
  await still(page);
  await two.button.scrollIntoViewIfNeeded();
  const was = await topOf(page, first);
  await two.button.click();
  await expect(boxes(page)).toHaveCount(1);
  await expect(two.field).toHaveValue('');
  await expect(two.field).toBeFocused();
  expect(Math.abs((await topOf(page, first)) - was)).toBeLessThan(1);
  await expect(one.button).toHaveText('Continue reply');

  // Nothing written, nothing to continue; Escape gives focus back, and the bar is there again with its own text.
  await two.field.press('Escape');
  await expect(two.button).toBeFocused();
  await expect(two.button).toHaveText('Reply');
  await expect(boxes(page)).toHaveCount(0);
  await expect(dock(page).getByRole('textbox')).toHaveValue('For the post');

  // An edit and a reply give way to each other as well, and each keeps its words.
  await one.button.click();
  await expect(one.field).toHaveValue('To the second');
  const edit = async () => {
    await row(page, third).getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
  };
  await edit();
  const own = row(page, third).getByRole('textbox', { name: 'Edit your comment' });
  await expect(own).toBeFocused();
  await expect(boxes(page)).toHaveCount(1);
  await own.fill('Not saved yet');
  await one.button.click();
  await expect(own).toHaveCount(0);
  await expect(one.field).toHaveValue('To the second');
  await one.cancel.click();
  await expect(one.button).toBeFocused();
  await expect(one.button).toHaveText('Continue reply');
  await edit();
  await expect(own).toHaveValue('Not saved yet');
});

test('a fold takes the box along and brings it back as it was, for a reply and for an edit', async ({ page }) => {
  await openThread(page);
  const [parent, answered] = seed.comments.chain as [string, string];
  const { button, field } = replyTo(page, answered);
  await button.click();
  await field.fill('Half a reply');
  // The comment itself, then the one it stands under.
  for (const id of [answered, parent]) {
    await fold(page, id).click();
    await expect(boxes(page)).toHaveCount(0);
    await expect(dock(page)).toBeVisible();
    await fold(page, id).click();
    await expect(field).toHaveValue('Half a reply');
  }

  const { third } = seed.comments;
  await row(page, third).getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const own = row(page, third).getByRole('textbox', { name: 'Edit your comment' });
  await own.fill('Half an edit');
  await fold(page, third).click();
  await expect(own).toHaveCount(0);
  await fold(page, third).click();
  await expect(own).toHaveValue('Half an edit');
});

test('a refusal is said at the field and keeps the text, a text over the limit is not sent, and then it goes', async ({ page }) => {
  await openThread(page);
  let refused = 0;
  await page.route(`**/post/${seed.posts.thread}/comments`, async (route) => {
    refused += 1;
    if (refused > 1) return route.fallback();
    await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'rate.limited' }) });
  });
  const { button, box, field, send } = replyTo(page, seed.comments.first);
  await button.click();
  await field.fill(`Sent twice ${seed.suffix}`);
  await field.press('ControlOrMeta+Enter');
  await expect(box).toHaveAttribute('aria-busy', 'true');
  await expect(box.getByRole('alert')).toHaveText('You are commenting too fast. Wait a few minutes and try again.');
  await expect(field).toHaveValue(`Sent twice ${seed.suffix}`);
  await expect(field).toBeFocused();

  await field.fill('a'.repeat(10_001));
  await send.click();
  await expect(box.getByRole('alert')).toHaveText('1 character over the limit of 10,000. Shorten the reply to send it.');
  expect(refused).toBe(1);
  await field.fill(`Sent twice ${seed.suffix}`);
  await send.click();
  await expect(row(page, seed.comments.first).getByText(`Sent twice ${seed.suffix}`)).toBeVisible();
  await expect(boxes(page)).toHaveCount(0);
  await expect(button).toHaveText('Reply');
});

test('a posted reply takes focus where the sort puts it, brought into view, and the answered comment does not move', async ({ page }) => {
  // Short enough that a reply sorted last under the second comment, whose replies go deep, lands out of view.
  await page.setViewportSize({ width: 1280, height: 520 });
  await openThread(page);
  const { second } = seed.comments;
  const { button, field } = replyTo(page, second);
  const post = async (text: string) => {
    await button.click();
    await field.fill(text);
    await still(page);
    const was = await topOf(page, second);
    await field.press('ControlOrMeta+Enter');
    const posted = page.locator(`.pb-comment:has(> .pb-comment__main > .pb-comment__text:has-text("${text}"))`);
    await expect(posted.getByRole('button', { name: 'More actions' })).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: 'Reply posted.' })).toHaveCount(1);
    await expect(posted).toBeInViewport({ ratio: 1 });
    return { posted, was };
  };
  const { was } = await post(`Hot ${seed.suffix}`);
  expect(Math.abs((await topOf(page, second)) - was)).toBeLessThan(1);

  await pickSort(page, 'Old');
  await expect(row(page, second)).toBeVisible();
  const scrolled = await page.evaluate(() => scrollY);
  const { posted } = await post(`Old ${seed.suffix}`);
  // The page has gone to it and marks it for a moment, clear of the docked reply.
  await expect(posted).toHaveAttribute('data-marked', '');
  await expect(posted).not.toHaveAttribute('data-marked');
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(scrolled);
  await expect
    .poll(async () => (await posted.boundingBox())!.y + (await posted.boundingBox())!.height)
    .toBeLessThanOrEqual((await dock(page).boundingBox())!.y + 1);
});

test('a reader who writes elsewhere before the page is loaded again keeps the caret and their place', async ({ page }) => {
  await openThread(page);
  const [one, two] = [replyTo(page, seed.comments.third), replyTo(page, seed.comments.first)];
  await one.button.click();
  await one.field.fill(`Lands late ${seed.suffix}`);
  const release = await holdReload(page);
  await one.send.click();
  await expect(one.box).toHaveCount(0);
  await two.button.click();
  await two.field.pressSequentially('Already on ');
  await still(page);
  const was = await topOf(page, seed.comments.first);
  release();
  await expect(row(page, seed.comments.third).getByText(`Lands late ${seed.suffix}`)).toBeVisible();
  await still(page);
  await expect(two.field).toBeFocused();
  await page.keyboard.type('the next');
  await expect(two.field).toHaveValue('Already on the next');
  expect(Math.abs((await topOf(page, seed.comments.first)) - was)).toBeLessThan(1);
  await expect(page.locator('.muxui-toast')).toHaveCount(0);
});

test('a reader who scrolls on while the reply is sent is left where they are', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await openThread(page);
  const { third } = seed.comments;
  const { button, box, field, send } = replyTo(page, third);
  await button.click();
  await field.fill(`Scrolled past ${seed.suffix}`);
  await still(page);
  const release = await holdReload(page);
  await send.click();
  await page.mouse.wheel(0, -200);
  await expect(box).toHaveCount(0);
  await still(page);
  const was = await topOf(page, third);
  release();
  await expect(row(page, third).getByText(`Scrolled past ${seed.suffix}`)).toBeAttached();
  await still(page);
  expect(await page.evaluate(() => document.activeElement?.className ?? '')).not.toContain('pb-comment__menu');
  expect(Math.abs((await topOf(page, third)) - was)).toBeLessThan(1);
});

test('a refusal is said although the box is folded away, and it is at the field on unfolding; Ctrl+Enter just after Escape still sends', async ({
  page,
}) => {
  await openThread(page);
  const { third } = seed.comments;
  await page.route(`**/post/${seed.posts.thread}/comments`, (route) =>
    route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'rate.limited' }) }),
  );
  const { button, box, field } = replyTo(page, third);
  const refusal = 'You are commenting too fast. Wait a few minutes and try again.';
  await button.click();
  await field.fill('Folded away');
  await field.press('ControlOrMeta+Enter');
  await fold(page, third).click();
  await expect(page.locator('.muxui-toast')).toContainText(refusal);
  await fold(page, third).click();
  await expect(box.getByRole('alert')).toHaveText(refusal);

  // In one go, well inside the fade.
  await field.evaluate((el) => {
    el.focus();
    for (const init of [{ key: 'Escape' }, { key: 'Enter', ctrlKey: true }])
      el.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }));
  });
  await expect(box).toHaveAttribute('aria-busy', 'true');
  await expect(box.getByRole('alert')).toHaveText(refusal);
  await expect(field).toHaveValue('Folded away');
  await expect(box.locator('..')).toHaveCSS('opacity', '1');
});

test('a comment removed while it is answered keeps what was written within reach, and focus on its row', async ({ page }) => {
  await openThread(page);
  const { first, third } = seed.comments;
  const remove = async (id: string) => {
    const { button, field, cancel } = replyTo(page, id);
    await button.click();
    if (id === third) await field.fill('Too late');
    // The replier's own, so its Delete is in its menu; the box stays with its text.
    await row(page, id).getByRole('button', { name: 'More actions' }).first().click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete comment' }).click();
    await expect(row(page, id)).toHaveAttribute('data-tombstone', 'true');
    await cancel.click();
    await expect(boxes(page)).toHaveCount(0);
    return { button, field };
  };
  const kept = await remove(third);
  await expect(kept.button).toBeFocused();
  await expect(kept.button).toHaveText('Continue reply');
  await kept.button.click();
  await expect(kept.field).toHaveValue('Too late');
  await kept.field.fill('');
  await kept.field.press('Escape');
  await expect(kept.button).toHaveCount(0);
  await expect(fold(page, third)).toBeFocused();
  await remove(first);
  await expect(fold(page, first)).toBeFocused();
});

test('a reply deeper than the page shows says it is posted, with a link to it', async ({ page }) => {
  await openThread(page);
  const { button, field } = replyTo(page, seed.comments.chain[5]!);
  await button.click();
  await field.fill(`Too deep ${seed.suffix}`);
  await field.press('ControlOrMeta+Enter');
  await expect(button).toBeFocused();
  await expect(boxes(page)).toHaveCount(0);
  await page.locator('.muxui-toast').getByRole('link', { name: 'View reply' }).click();
  await page.waitForURL(new RegExp(`/post/${seed.posts.thread}/comments/[0-9a-f-]+$`));
  await expect(page.locator('.pb-comment[data-focus] > .pb-comment__main > .pb-comment__text')).toHaveText(`Too deep ${seed.suffix}`);
});

const phone: BrowserContextOptions = { viewport: { width: 390, height: 844 }, hasTouch: true };

test('on a phone the box is as wide as the thread four levels deep, and stands clear of the keyboard, also on the last comment', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ ...phone, reducedMotion: 'no-preference', baseURL });
  const page = await context.newPage();
  // A keyboard over the lower 336px of the window while a text has focus, reported in small steps.
  await page.addInitScript(() => {
    const shown = Object.assign(new EventTarget(), {
      offsetTop: 0,
      offsetLeft: 0,
      height: 844,
      width: 390,
      scale: 1,
      pageTop: 0,
      pageLeft: 0,
    });
    Object.defineProperty(window, 'visualViewport', { get: () => shown, configurable: true });
    for (const type of ['focusin', 'focusout'])
      document.addEventListener(type, () =>
        setTimeout(() => {
          const to = document.activeElement?.matches('textarea') ? 508 : 844;
          const step = () => {
            if (shown.height === to || (document.activeElement?.matches('textarea') ? 508 : 844) !== to) return;
            shown.height += Math.sign(to - shown.height) * 42;
            shown.dispatchEvent(new Event('resize'));
            requestAnimationFrame(step);
          };
          step();
        }),
      );
  });
  await openThread(page);
  const thread = (await page.locator('.pb-thread').boundingBox())!;
  /** The whole box is over the keyboard, and the end of the comment it answers over the box. */
  const clear = async (id: string) => {
    const { button, box, field } = replyTo(page, id);
    await button.tap();
    await expect(field).toBeFocused();
    await expect(box.getByRole('button', { name: 'Bold' })).toBeVisible();
    await expect.poll(async () => (await box.boundingBox())!.y + (await box.boundingBox())!.height).toBeLessThanOrEqual(508);
    const [at, above] = [(await box.boundingBox())!, (await button.boundingBox())!];
    expect(above.y).toBeGreaterThan(0);
    expect(above.y + above.height).toBeLessThanOrEqual(at.y + 1);
    return at;
  };
  const deep = await clear(seed.comments.chain[3]!);
  expect(Math.abs(deep.x - thread.x)).toBeLessThan(1);
  expect(Math.abs(deep.width - thread.width)).toBeLessThan(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  // The tap on another comment's Reply puts the keyboard away and brings it back: the page keeps its length meanwhile.
  const { field, cancel } = replyTo(page, seed.comments.third);
  await clear(seed.comments.third);
  // A tap on the box's own space folds nothing.
  const foot = (await cancel.boundingBox())!;
  await page.touchscreen.tap(foot.x - 20, foot.y + foot.height / 2);
  await expect(field).toHaveCount(1);
  // The room the keyboard needs at the page's end goes with the box, by a fold as by Cancel.
  const room = (px: string) => expect(page.locator('.th-thread')).toHaveCSS('padding-bottom', px);
  await room('336px');
  await fold(page, seed.comments.third).tap();
  await expect(boxes(page)).toHaveCount(0);
  await room('0px');
  await fold(page, seed.comments.third).tap();
  await field.tap();
  await room('336px');
  await cancel.tap();
  await expect(boxes(page)).toHaveCount(0);
  await room('0px');
  await context.close();
});

test('without scripts Reply leads to the page with the box in place, which posts as a form', async ({ browser, baseURL, page }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const plain = await context.newPage();
  await plain.goto('/auth/sign-in');
  await signIn(plain, `@${seed.replier.name}`, seed.password);
  await plain.waitForURL('/');
  const path = `/post/${seed.posts.thread}`;
  await plain.goto(path);
  const { second } = seed.comments;
  const link = row(plain, second).locator('> .pb-comment__main > .pb-comment__actions').getByRole('link', { name: 'Reply', exact: true });
  await link.click();
  await expect(plain).toHaveURL(new RegExp(`[?&]reply=${second}#comment-${second}$`));
  const { box, field, send } = replyTo(plain, second);
  await expect(dock(plain)).toBeHidden();
  await expect(box.getByRole('button', { name: 'Bold' })).toHaveCount(0);
  await box.getByRole('link', { name: 'Cancel' }).click();
  await expect(box).toHaveCount(0);
  await expect(dock(plain)).toBeVisible();
  await link.click();
  await field.fill(`Plainly ${seed.suffix}`);
  await send.click();
  await expect(plain).toHaveURL(new RegExp(`${path}#comment-[0-9a-f-]+$`));
  await expect(row(plain, second).getByText(`Plainly ${seed.suffix}`)).toBeVisible();

  // A comment that is not there, or a post that takes no reply, is simply the page.
  for (const address of [`${path}?reply=0192f5a0-1234-7abc-8def-0123456789ab`, `/post/${seed.posts.locked}?reply=${second}`]) {
    expect((await plain.goto(address))!.status()).toBe(200);
    await expect(boxes(plain)).toHaveCount(0);
  }
  await context.close();

  // With scripts the same address hydrates with the box open, and Cancel takes it out of the address.
  const log = recordConsole(page);
  await openThread(page, seed.replier.name, `${path}?reply=${second}`);
  await replyTo(page, second).cancel.click();
  await expect(boxes(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/reply=/);
  expect(log.hydrationProblems()).toEqual([]);
});
