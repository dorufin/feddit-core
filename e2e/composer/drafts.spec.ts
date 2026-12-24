import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { expectAccessible } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import {
  choose,
  composeIn,
  drafts,
  freshBrowser,
  openChooser,
  paste,
  pill,
  post,
  published,
  seed,
  type Seed,
  signedIn,
  text,
  title,
} from './support.ts';

// Drafts, kept in this browser as a list, and leaving with something written: Close and Discard ask, every other way out
// keeps it by itself. That another person never sees them is viewer.spec.ts's.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

let world: Seed;
let poster: BrowserContext;
test.beforeAll(async ({ browser, baseURL }) => {
  world = seed();
  poster = await signedIn(browser, baseURL!, world.people.poster, world.password);
});
test.afterAll(() => poster.close());

/** Create post in a browser with nothing stored; `path` first, as the page one comes from. */
async function start(browser: Browser, baseURL: string, from = '/subscribed') {
  const context = await freshBrowser(browser, baseURL, poster);
  const page = await context.newPage();
  await gotoHydrated(page, from);
  await compose(page);
  await expect(title(page)).toBeVisible();
  return { context, page };
}
const compose = (page: Page) => page.getByRole('banner').getByRole('link', { name: 'Create post' }).click();
const saved = (page: Page) => page.getByText('Draft saved in this browser.').first();
const asked = (page: Page) => page.getByRole('alertdialog', { name: 'Save this as a draft?' });
const dismiss = (page: Page) => page.getByRole('alertdialog', { name: 'Notification' }).getByRole('button').first().click();
const menu = (page: Page) => page.getByRole('button', { name: 'Drafts' });
const entry = (page: Page, name: string) => page.getByRole('grid', { name: 'Drafts' }).getByRole('row', { name });

test('several drafts for one community are a list: each opens with all it had, and is deleted by its button', async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await start(browser, baseURL!);
  const { handle } = world.communities.open;
  await menu(page).click();
  await expect(page.getByText('No drafts in this browser.')).toBeVisible();
  await page.keyboard.press('Escape');
  for (const name of ['First of two', 'Second of two']) {
    await gotoHydrated(page, composeIn(handle));
    await title(page).fill(name);
    await text(page).fill(`${name}, in words`);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(saved(page)).toBeVisible();
  }
  await gotoHydrated(page, '/submit');
  // Nothing comes back by itself.
  await expect(title(page)).toHaveValue('');
  await menu(page).click();
  await expect(page.getByRole('grid', { name: 'Drafts' }).getByRole('row')).toHaveCount(2);
  await expect(entry(page, 'Second of two')).toContainText(`${handle} \u00b7 1\u00a0minute\u00a0ago`);
  await expectAccessible(page, { within: '[role="dialog"]' });
  await entry(page, 'First of two').click();
  await expect(title(page)).toHaveValue('First of two');
  await expect(text(page)).toHaveValue('First of two, in words');
  await expect(pill(page)).toHaveAccessibleName(`Community: ${handle}`);
  await menu(page).click();
  await page.getByRole('button', { name: 'Delete the draft Second of two' }).click();
  await expect(page.getByRole('grid', { name: 'Drafts' }).getByRole('row')).toHaveCount(1);
  expect(await drafts(page)).toEqual([`First of two / ${handle}`]);
  await page.keyboard.press('Escape');
  // Posting takes its own draft with it, and no other.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.includes(':draft-'))!;
    localStorage.setItem(`${key}-other`, localStorage.getItem(key)!.replace('First of two', 'Another'));
  });
  await post(page).click();
  await page.waitForURL(published);
  expect(await drafts(page)).toEqual([`Another / ${handle}`]);
  await context.close();
});

test('opening a draft keeps what was being written, and a draft keeps its link', async ({ browser, baseURL }) => {
  const { context, page } = await start(browser, baseURL!);
  await title(page).fill('With a link');
  await paste(page, 'https://example.test/kept');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(saved(page)).toBeVisible();
  await gotoHydrated(page, '/submit');
  await title(page).fill('Being written');
  await menu(page).click();
  await entry(page, 'With a link').click();
  await expect(page.locator('.post-link')).toContainText('example.test/kept');
  expect(await drafts(page)).toEqual(['Being written / none', 'With a link / none']);
  await context.close();
});

test('Discard asks: Keep writing changes nothing, Save draft keeps it and leaves, Discard leaves none', async ({ browser, baseURL }) => {
  const { context, page } = await start(browser, baseURL!);
  await expect(page.getByRole('button', { name: 'Discard' })).toBeDisabled();
  await title(page).fill('Unfinished');
  const discard = page.getByRole('button', { name: 'Discard' });
  await discard.click();
  await expect(asked(page)).toContainText('It is kept in this browser.');
  await expectAccessible(page);
  await asked(page).getByRole('button', { name: 'Keep writing' }).click();
  await expect(asked(page)).toHaveCount(0);
  await expect(discard).toBeFocused();
  await expect(title(page)).toHaveValue('Unfinished');
  await discard.click();
  await asked(page).getByRole('button', { name: 'Save draft' }).click();
  await page.waitForURL('**/subscribed');
  expect(await drafts(page)).toEqual(['Unfinished / none']);

  await compose(page);
  await menu(page).click();
  await entry(page, 'Unfinished').click();
  await title(page).fill('Unfinished, and unwanted');
  await discard.click();
  await asked(page).getByRole('button', { name: 'Discard' }).click();
  await page.waitForURL('**/subscribed');
  expect(await drafts(page)).toEqual([]);
  await context.close();
});

test('Back and a link keep it as a draft by themselves, once, and nothing written leaves none', async ({ browser, baseURL }) => {
  const { context, page } = await start(browser, baseURL!);
  await page.goBack();
  await page.waitForURL('**/subscribed');
  await compose(page);
  await title(page).fill('Left by Back');
  await page.goBack();
  await expect(saved(page)).toBeVisible();
  expect(await drafts(page)).toEqual(['Left by Back / none']);
  // The notice lies over the header for a while.
  await dismiss(page);
  await compose(page);
  await menu(page).click();
  await entry(page, 'Left by Back').click();
  await text(page).fill('And by a link, with more');
  await page.getByRole('navigation').getByRole('link', { name: 'Local', exact: true }).first().click();
  await page.waitForURL('**/local');
  // The address changes before the page does.
  await expect(title(page)).toHaveCount(0);
  expect(await drafts(page)).toEqual(['Left by Back / none']);
  // The window going away as well.
  await compose(page);
  await title(page).fill('Left by closing');
  await page.goto('/about');
  expect(await drafts(page)).toEqual(['Left by Back / none', 'Left by closing / none']);
  await context.close();
});

test('the drafts people already had are in the list, and what Browse had carried opens', async ({ browser, baseURL }) => {
  const { context, page } = await start(browser, baseURL!);
  const { open, remote } = world.communities;
  await page.evaluate(
    ([open, remote]) => {
      const own = `feddit-core.draft:${localStorage.getItem('pb-viewer')}:`;
      const old = (title: string, more = {}) => JSON.stringify({ type: 'text', title, url: '', body: 'Words', nsfw: false, ...more });
      localStorage.setItem(`${own}${open}`, old('For the open one'));
      localStorage.setItem(`${own}${remote}`, old('A link', { type: 'link', url: 'https://example.test/old' }));
      localStorage.setItem(`${own}none`, old('For none'));
      localStorage.setItem(`${own}carried`, old('Carried'));
      // From before drafts were a person's: never offered.
      localStorage.setItem(`feddit-core.draft.${open}`, old('Nobody’s'));
    },
    [open.id, remote.id],
  );
  await gotoHydrated(page, '/submit');
  await expect(title(page)).toHaveValue('Carried');
  expect(await drafts(page)).toEqual([
    'A link / ' + remote.handle.split('@')[0],
    'Carried / none',
    'For none / none',
    `For the open one / ${open.handle}`,
  ]);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((name) => /\.draft[.:](?!.*:draft-)/.test(name)))).toEqual([]);
  await menu(page).click();
  await expect(entry(page, 'For the open one')).toContainText('Saved earlier');
  await entry(page, 'A link').click();
  await expect(page.locator('.post-link')).toContainText('example.test/old');
  // It opened once.
  await gotoHydrated(page, '/submit');
  await expect(title(page)).toHaveValue('');
  await context.close();
});

test('a browser that keeps no drafts says so, and is asked about before the text is lost', async ({ browser, baseURL }) => {
  const { context, page } = await start(browser, baseURL!);
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name.includes('.draft:')) throw new DOMException('full', 'QuotaExceededError');
      return setItem.call(this, name, value);
    };
  });
  await title(page).fill('Nowhere to keep it');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('This browser would not keep the draft.').first()).toBeVisible();
  await dismiss(page);
  await openChooser(page);
  await page.getByRole('option', { name: 'Browse all communities' }).click();
  const lost = page.getByRole('alertdialog', { name: 'Leave without saving?' });
  await expect(lost.getByRole('button')).toHaveText(['Discard', 'Keep writing']);
  await lost.getByRole('button', { name: 'Keep writing' }).click();
  await expect(title(page)).toHaveValue('Nowhere to keep it');

  // Back and a link are held as well: nothing goes without a word.
  await page.goBack();
  await lost.getByRole('button', { name: 'Keep writing' }).click();
  await expect(lost).toHaveCount(0);
  await expect(page).toHaveURL(/\/submit$/);
  await expect(title(page)).toHaveValue('Nowhere to keep it');
  const local = page.getByRole('navigation').getByRole('link', { name: 'Local', exact: true }).first();
  await local.click();
  await lost.getByRole('button', { name: 'Discard' }).click();
  await page.waitForURL('**/local');
  await expect(title(page)).toHaveCount(0);
  await compose(page);
  await title(page).fill('Posted after all');
  await choose(page, world.communities.open.handle);
  await post(page).click();
  await page.waitForURL(published);
  await context.close();
});

test('while a post is on its way no draft can be opened in its place, and posting takes only its own', async ({ browser, baseURL }) => {
  const { context, page } = await start(browser, baseURL!);
  await title(page).fill('Another draft');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(saved(page)).toBeVisible();
  /** Holds what is posted until the returned function is called. */
  const hold = async () => {
    let release!: () => void;
    const later = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/submit', async (route) => {
      if (route.request().method() === 'POST') await later;
      await route.continue();
    });
    return release;
  };
  await gotoHydrated(page, composeIn(world.communities.open.handle));
  await title(page).fill('On its way');
  let release = await hold();
  await post(page).click();
  await expect(page.locator('form.cmp')).toHaveAttribute('aria-busy', 'true');
  for (const button of [menu(page), pill(page), page.getByRole('button', { name: 'Discard' })]) await expect(button).toBeDisabled();
  release();
  await page.waitForURL(published);
  expect(await drafts(page)).toEqual(['Another draft / none']);

  // Left while it is sending: kept until it arrives, and what was written since is not the post's to take.
  const { handle } = world.communities.open;
  for (const [more, left] of [
    ['', []],
    [', and more', [`Left behind, and more / ${handle}`]],
  ] as const) {
    await page.unroute('**/submit');
    await gotoHydrated(page, '/subscribed');
    await compose(page);
    await choose(page, handle);
    await title(page).fill('Left behind');
    release = await hold();
    await post(page).click();
    await expect(page.locator('form.cmp')).toHaveAttribute('aria-busy', 'true');
    await title(page).fill(`Left behind${more}`);
    await page.goBack();
    await expect(title(page)).toHaveCount(0);
    expect(await drafts(page)).toEqual(['Another draft / none', `Left behind${more} / ${handle}`]);
    const arrived = page.waitForResponse((response) => response.url().endsWith('/submit') && response.request().method() === 'POST');
    release();
    await arrived;
    await expect.poll(() => drafts(page)).toEqual(['Another draft / none', ...left]);
  }
  await context.close();
});

test('a draft without a community leaves the description and marks of the one before it behind', async ({ browser, baseURL }) => {
  const { context, page } = await start(browser, baseURL!);
  await page.setViewportSize({ width: 1440, height: 900 });
  await title(page).fill('For nowhere yet');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await gotoHydrated(page, composeIn(world.communities.adult.handle));
  const nsfw = page.getByRole('button', { name: 'NSFW' });
  await expect(nsfw).toBeDisabled();
  await menu(page).click();
  await entry(page, 'For nowhere yet').click();
  await expect(pill(page)).toHaveText('Choose community');
  await expect(page.getByRole('complementary', { name: 'About this community' })).toHaveText(
    'Choose a community to see its description and rules.',
  );
  await expect(nsfw).toBeEnabled();
  await expect(nsfw).toHaveAttribute('aria-pressed', 'false');
  await context.close();
});

test('discarded where Back finds the same form, it is empty, and what is written next is kept again', async ({ browser, baseURL }) => {
  const from = `/c/${world.communities.open.handle}`;
  const { context, page } = await start(browser, baseURL!, from);
  // Another address of the same page: an entry of its own in the history.
  await compose(page);
  await page.waitForURL(/\/submit$/);
  await title(page).fill('Thrown away');
  await page.getByRole('button', { name: 'Discard' }).click();
  await asked(page).getByRole('button', { name: 'Discard' }).click();
  await page.waitForURL(/\/submit\?community=/);
  await expect(title(page)).toHaveValue('');
  await title(page).fill('Written after');
  await page.goBack();
  await page.waitForURL(`**${from}`);
  await expect(title(page)).toHaveCount(0);
  expect(await drafts(page)).toEqual([`Written after / ${world.communities.open.handle}`]);
  await context.close();
});
