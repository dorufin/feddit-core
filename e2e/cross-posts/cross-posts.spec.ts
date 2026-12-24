import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { choose, community, openChooser, paste, signedIn, text, title } from '../composer/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// Where else a post's link is discussed (the button beside Share on the post's page and in a row, its list, the way to the
// busiest under an empty thread) and Cross-post, on a computer, on a phone and without scripts (seed-cross.ts).
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

type Row = { id: string; title: string };
type Seed = {
  password: string;
  viewer: string;
  author: string;
  link: string;
  handles: Record<'tide' | 'harbour' | 'clocks' | 'hidden' | 'free' | 'long', string>;
  posts: Record<'quiet' | 'busy' | 'small' | 'alone' | 'empty', Row>;
};

let seed: Seed;
let context: BrowserContext;
test.beforeAll(async ({ browser }, info) => {
  seed = JSON.parse(
    execFileSync('node', ['packages/core/src/testing/seed-cross.ts', 'e2e'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
  ) as Seed;
  context = await signedIn(browser, info.project.use.baseURL!, seed.viewer, seed.password);
});
test.afterAll(() => context?.close());

const phone = { width: 390, height: 844 };
const button = (page: Page) => page.getByRole('button', { name: 'Also in 3 communities' });
const list = (page: Page) => page.getByRole('list', { name: 'Discussions of this link' });
/** The list as it stands, most comments first: nothing of the removed post, which has the most. */
const discussions = [
  /Harbour Towns.*152 comments · 486 points/,
  /Far Shore.*9 comments/,
  /Clocks.*2 comments/,
  /Tidepools This post.*0 comments/,
];
const row = (page: Page, { title: name }: Row) => page.locator('article').filter({ has: page.getByRole('heading', { name }) });
const inView = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('the post’s page, signed out: the button in words opens the list, and an entry leads to its discussion', async ({ page }) => {
  await gotoHydrated(page, `/post/${seed.posts.quiet.id}`);
  await expect(button(page).getByText('Also in 3 communities')).toBeVisible();
  await expect(button(page).getByText('3', { exact: true })).toBeHidden();
  await button(page).click();
  await expect(page.getByRole('dialog', { name: 'Also in 3 communities' })).toBeVisible();
  await expect(list(page).getByRole('listitem')).toHaveText(discussions);
  await page.keyboard.press('Escape');
  await expect(list(page)).toHaveCount(0);
  await expect(button(page)).toBeFocused();

  // An empty thread names the busiest.
  await expect(page.locator('#comments').getByText('152 comments in Harbour Towns.')).toBeVisible();
  await expect(page.locator('#comments').getByRole('link', { name: 'See that post' })).toHaveAttribute(
    'href',
    `/post/${seed.posts.busy.id}`,
  );

  await button(page).click();
  await list(page)
    .getByRole('link', { name: /Harbour Towns/ })
    .click();
  await expect(page).toHaveURL(`/post/${seed.posts.busy.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(seed.posts.busy.title);
  await expect(list(page)).toHaveCount(0);
  // The one being read has the mark now.
  await button(page).click();
  await expect(list(page).getByRole('listitem').first()).toHaveText(/Harbour Towns This post/);
});

test('nothing where nobody else has the link, and no Cross-post signed out', async ({ page }) => {
  await gotoHydrated(page, `/post/${seed.posts.alone.id}`);
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Copy post link' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Cross-post' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Also in/ })).toHaveCount(0);
});

for (const view of ['card', 'compact'] as const)
  test(`a row in ${view}: the number beside Share, the same list, and none on a link that is alone`, async () => {
    const page = await context.newPage();
    await gotoHydrated(page, '/subscribed');
    if (view === 'compact') {
      await page.getByRole('button', { name: 'View: Card' }).click();
      await page.getByRole('menuitemradio', { name: 'Compact' }).click();
    }
    await expect(row(page, seed.posts.quiet)).toHaveAttribute('data-density', view);
    const here = row(page, seed.posts.quiet).getByRole('button', { name: 'Also in 3 communities' });
    await expect(here).toHaveText('3');
    await expect(row(page, seed.posts.alone).getByRole('button', { name: /^Also in/ })).toHaveCount(0);
    await here.click();
    await expect(list(page).getByRole('listitem')).toHaveText(discussions);
    await list(page)
      .getByRole('link', { name: /Harbour Towns/ })
      .click();
    await expect(page).toHaveURL(`/post/${seed.posts.busy.id}`);
    await page.close();
  });

/** The requests for a list that this page sends; `answer` decides each, by its number from 1. */
async function lists(page: Page, answer: (n: number) => 'pass' | 'fail' = () => 'pass') {
  const asked = { times: 0 };
  await page.route(
    (address) => address.pathname.startsWith('/_serverFn/') && decodeURIComponent(address.search).includes(seed.posts.quiet.id),
    (route) => (answer(++asked.times) === 'pass' ? route.continue() : route.abort()),
  );
  return asked;
}

test('the list is asked for as the pointer rests on the button, not as it passes over', async ({ page }) => {
  await gotoHydrated(page, `/post/${seed.posts.quiet.id}`);
  const asked = await lists(page);
  await button(page).hover();
  await page.waitForTimeout(200);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(800);
  expect(asked.times).toBe(0);
  await button(page).hover();
  await expect.poll(() => asked.times).toBe(1);
  await button(page).click();
  await expect(list(page).getByRole('listitem')).toHaveText(discussions);
  expect(asked.times).toBe(1);
});

test('a list the pointer asked for in vain is asked for again at the press, which stays on the page', async ({ page }) => {
  await gotoHydrated(page, `/post/${seed.posts.quiet.id}`);
  const asked = await lists(page, (n) => (n === 1 ? 'fail' : 'pass'));
  await button(page).hover();
  await expect.poll(() => asked.times).toBe(1);
  await button(page).click();
  await expect(list(page).getByRole('listitem')).toHaveText(discussions);
  await expect(page).toHaveURL(`/post/${seed.posts.quiet.id}`);
});

test('a list that does not come at all: the press leads to it in the page; one that is on screen already stays', async ({ page }) => {
  await gotoHydrated(page, `/post/${seed.posts.quiet.id}`);
  let failing = false;
  const asked = await lists(page, () => (failing ? 'fail' : 'pass'));
  await button(page).click();
  await expect(list(page).getByRole('listitem')).toHaveText(discussions);
  await page.keyboard.press('Escape');
  failing = true;
  await button(page).click();
  await expect.poll(() => asked.times).toBe(3);
  await expect(list(page).getByRole('listitem')).toHaveText(discussions);
  await expect(page).toHaveURL(`/post/${seed.posts.quiet.id}`);

  await page.reload();
  await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
  await button(page).click();
  await expect(page).toHaveURL(`/post/${seed.posts.quiet.id}?also=1#also`);
  await expect(list(page).getByRole('listitem')).toHaveText(discussions);
});

test('a community named in one long word wraps under an empty thread, on a narrow phone too', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await gotoHydrated(page, `/post/${seed.posts.empty.id}`);
  await expect(page.getByText('1,204 comments in Harbourandestuary')).toBeVisible();
  await expect(page.locator('#comments').getByRole('link', { name: 'See that post' })).toBeVisible();
  expect(await inView(page)).toBe(true);
});

test('on a phone: the number alone, and the list in a sheet', async ({ page }) => {
  await page.setViewportSize(phone);
  await gotoHydrated(page, `/post/${seed.posts.quiet.id}`);
  await expect(button(page).getByText('Also in 3 communities')).toBeHidden();
  await expect(button(page).getByText('3', { exact: true })).toBeVisible();
  await button(page).click();
  const sheet = page.getByRole('dialog', { name: 'Also in 3 communities' });
  await expect(sheet.getByRole('listitem')).toHaveText(discussions);
  expect(await inView(page)).toBe(true);
  await sheet.getByRole('link', { name: /Clocks/ }).click();
  await expect(page).toHaveURL(`/post/${seed.posts.small.id}`);
});

test('rows on a phone, in both views: the button on the actions’ one line, and a press inside the sheet or beside it opens no post', async () => {
  const page = await context.newPage();
  for (const view of ['Card', 'Compact'] as const) {
    // The view is chosen where it has a button of its own; a phone can fold it into Sort's menu.
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoHydrated(page, '/subscribed');
    if ((await row(page, seed.posts.quiet).getAttribute('data-density')) !== view.toLowerCase()) {
      await page.getByRole('button', { name: /^View: / }).click();
      await page.getByRole('menuitemradio', { name: view }).click();
    }
    const quiet = row(page, seed.posts.quiet);
    await expect(quiet).toHaveAttribute('data-density', view.toLowerCase());
    // Beside Compact's tile a 320px window has room for the button on a second line only.
    for (const width of [view === 'Card' ? 320 : 360, phone.width]) {
      await page.setViewportSize({ ...phone, width });
      // Once the page has settled at the new width.
      await expect.poll(() => inView(page)).toBe(true);
      const tops = await quiet.locator('.pb-post__actions > *').evaluateAll((items) =>
        items
          .map((item) => item.getBoundingClientRect())
          .filter(({ width: wide }) => wide > 0)
          .map(({ top, height }) => Math.round(top + height / 2)),
      );
      expect(Math.max(...tops) - Math.min(...tops), `${view} at ${width}px`).toBeLessThanOrEqual(2);
    }
    const here = quiet.getByRole('button', { name: 'Also in 3 communities' });
    const sheet = page.getByRole('dialog', { name: 'Also in 3 communities' });
    await here.click();
    await expect(sheet.getByRole('listitem')).toHaveText(discussions);
    await sheet.getByRole('heading').click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toHaveCount(0);
    await here.click();
    await expect(sheet).toBeVisible();
    await page.mouse.click(195, 40);
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL('/subscribed');
  }
  await page.close();
});

test('Cross-post fills Create post in; a community that has the link says so, in the list and once chosen', async () => {
  const page = await context.newPage();
  await gotoHydrated(page, `/post/${seed.posts.quiet.id}`);
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Cross-post' }).click();
  await expect(page).toHaveURL(`/submit?crosspost=${seed.posts.quiet.id}`);
  await expect(title(page)).toHaveValue(seed.posts.quiet.title);
  await expect(text(page)).toHaveValue(
    new RegExp(
      `^Cross-posted from \\[Tidepools\\]\\(https://[^)]+/post/${seed.posts.quiet.id}\\)\\n\\n> Wrong on purpose\\.\\n>\\n> Any others\\?$`,
    ),
  );
  await expect(page.locator('.cmp__attachment')).toContainText('news.example');
  await expect(page.getByRole('button', { name: 'Choose community' })).toBeVisible();

  const chooser = await openChooser(page);
  await page.keyboard.type(`!xpharbour_`);
  await expect(community(page, seed.handles.harbour)).toContainText('Already has this link');
  await page.getByRole('searchbox', { name: 'Search communities' }).fill('!xpfree_');
  await expect(community(page, seed.handles.free)).not.toContainText('Already has this link');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(chooser).toHaveCount(0);

  await choose(page, seed.handles.harbour);
  const said = page.getByRole('status').filter({ hasText: 'Harbour Towns already has this link' });
  await expect(said).toContainText('152 comments, posted');
  await expect(said.getByRole('link', { name: 'See that post' })).toHaveAttribute('href', `/post/${seed.posts.busy.id}`);
  await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeEnabled();
  await choose(page, seed.handles.free);
  await expect(said).toHaveCount(0);
  await page.close();
});

test('left as it was opened, a cross-post leaves no draft behind and asks nothing', async () => {
  const page = await context.newPage();
  await gotoHydrated(page, `/post/${seed.posts.alone.id}`);
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Cross-post' }).click();
  await expect(title(page)).toHaveValue(seed.posts.alone.title);
  await page.goBack();
  await expect(page).toHaveURL(`/post/${seed.posts.alone.id}`);
  await expect(page.getByText('Draft saved in this browser.')).toHaveCount(0);
  await page.close();
});

test('the same is said of a link that is pasted, whichever way it is written', async () => {
  const page = await context.newPage();
  await gotoHydrated(page, `/submit?${new URLSearchParams({ community: seed.handles.clocks })}`);
  await title(page).focus();
  await paste(page, `${seed.link.replace('https://', 'http://www.')}/?utm_source=mail`);
  await expect(page.getByText('Clocks already has this link')).toBeVisible();
  // Nothing is said of a post that was removed.
  await choose(page, seed.handles.hidden);
  await expect(page.getByText(/already has this link/)).toHaveCount(0);
  await page.close();
});

test('without scripts: the button is a link that opens the list in the page, and Cross-post a link to the filled form', async ({
  browser,
}, info) => {
  const plain = await browser.newContext({
    baseURL: info.project.use.baseURL!,
    storageState: await context.storageState(),
    javaScriptEnabled: false,
  });
  const page = await plain.newPage();
  await page.goto(`/post/${seed.posts.quiet.id}`);
  await page.getByRole('link', { name: 'Also in 3 communities' }).click();
  await expect(page).toHaveURL(`/post/${seed.posts.quiet.id}?also=1#also`);
  await expect(list(page).getByRole('listitem')).toHaveText(discussions);
  await page.getByRole('link', { name: 'Cross-post' }).click();
  await expect(page.getByLabel('Title')).toHaveValue(seed.posts.quiet.title);
  await expect(page.getByRole('textbox', { name: 'Link' })).toHaveValue(seed.link);
  await expect(page.getByRole('option').filter({ hasText: `(!${seed.handles.harbour})` })).toHaveText(/Already has this link$/);
  await plain.close();
});

// Last: it adds a community to the link the tests above count.
test('a cross-post that is posted is one more discussion, and leads back to where it is from', async () => {
  const page = await context.newPage();
  await gotoHydrated(page, `/submit?crosspost=${seed.posts.quiet.id}`);
  await choose(page, seed.handles.free);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/post\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('button', { name: 'Also in 4 communities' })).toBeVisible();
  await expect(page.locator('.post-text').getByRole('link', { name: 'Tidepools' })).toHaveAttribute(
    'href',
    new RegExp(`/post/${seed.posts.quiet.id}$`),
  );
  await expect(page.locator('.post-text blockquote')).toContainText('Wrong on purpose.');
  await page.close();
});
