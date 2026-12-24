import { expect, test, type Page } from '@playwright/test';
import { landed, signIn, signOut } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { choose, pill, seed, type Seed, text, title } from './support.ts';

// A composer left open in one tab while another tab of the same browser changes who is signed in
// (shell/viewer-sync.ts reloads the tab's data when it is shown again): the words of the first
// person never reach the second person's form or their drafts.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

let world: Seed;
test.beforeAll(() => {
  world = seed();
});

/** The tab coming back to the foreground (headless pages are always "visible", so hide it first). */
async function showAgain(page: Page): Promise<void> {
  await page.evaluate(() => {
    const set = (state: string) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    set('hidden');
    set('visible');
  });
}

/** The actor id the browser's latest page load recorded (shell/viewer-sync.ts), once it differs from `not`. */
async function recordedViewer(page: Page, not?: string): Promise<string> {
  await expect
    .poll(async () => {
      const value = await page.evaluate(() => localStorage.getItem('pb-viewer'));
      return value !== null && value !== '' && value !== not;
    })
    .toBe(true);
  return (await page.evaluate(() => localStorage.getItem('pb-viewer')))!;
}

const createPost = (page: Page) => page.getByRole('banner').getByRole('link', { name: 'Create post' });

const draftsHolding = (page: Page, words: string) =>
  page.evaluate(
    (needle) =>
      Object.keys(localStorage).filter((name) => name.startsWith('feddit-core.draft:') && localStorage.getItem(name)?.includes(needle)),
    words,
  );

/**
 * Signs in as the poster in one tab, which `open` then puts the composer in with `words` typed;
 * a second tab of the same browser then signs out and signs in as the moderator, and the first
 * tab is shown again. Returns both tabs and the two actor ids.
 */
async function switchAccountBehind(page: Page, open: (tab: Page) => Promise<void>) {
  const { password, people } = world;
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${people.poster}`, password);
  await landed(page, '/');
  await open(page);
  const was = await recordedViewer(page);
  // Marks this document, so a reload would show.
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));

  const other = await page.context().newPage();
  await gotoHydrated(other, '/');
  await signOut(other);
  await gotoHydrated(other, '/auth/sign-in');
  await signIn(other, `@${people.moderator}`, password);
  await landed(other, '/');
  const now = await recordedViewer(other, was);
  await showAgain(page);
  return { other, was, now };
}

test('the form is the new person’s and empty, and what the first person wrote is kept as their draft alone', async ({ page }) => {
  const words = 'Typed by the first person';
  const { other, was, now } = await switchAccountBehind(page, async (tab) => {
    await gotoHydrated(tab, '/submit');
    await choose(tab, world.communities.open.handle);
    await title(tab).fill(words);
    await text(tab).fill(`${words}, in the text`);
  });

  // The same tab, now the second person's form: nothing typed, nothing chosen, and no drafts of theirs.
  await expect(title(page)).toHaveValue('');
  await expect(text(page)).toHaveValue('');
  await expect(pill(page)).toHaveText('Choose community');
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
  await page.getByRole('button', { name: 'Drafts' }).click();
  await expect(page.getByText('No drafts in this browser.')).toBeVisible();
  // Nobody pressed Save draft: the form going kept it, under the first person's key.
  expect(await draftsHolding(page, words)).toEqual([expect.stringMatching(new RegExp(`^feddit-core\\.draft:${was}:draft-`))]);
  expect(await page.evaluate((id) => Object.keys(localStorage).filter((name) => name.includes(id)), now)).toEqual([]);
  await other.close();
});

test('the page the router kept for the first person is not drawn for the second, and leaves their drafts alone', async ({ page }) => {
  const { handle } = world.communities.open;
  const words = 'Carried by the first person';
  const { other, was, now } = await switchAccountBehind(page, async (tab) => {
    await gotoHydrated(tab, `/c/${handle}`);
    await createPost(tab).click();
    await expect(pill(tab)).toHaveAccessibleName(`Community: ${handle}`);
    await tab.goBack();
    await expect(pill(tab)).toHaveCount(0);
    await tab.evaluate(
      (title) =>
        localStorage.setItem(
          `feddit-core.draft:${localStorage.getItem('pb-viewer')}:draft-carried`,
          JSON.stringify({ community: null, title, url: '', body: '', nsfw: false, savedAt: null, reopen: true }),
        ),
      words,
    );
  });
  await expect(page.getByRole('banner')).toContainText(`Account: ${world.people.moderator}`);
  // The answer for the second person is slow, so what is drawn before it can be seen.
  let release!: () => void;
  const later = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (address) => address.pathname.startsWith('/_serverFn/'),
    async (route) => {
      await later;
      await route.continue();
    },
  );
  await createPost(page).click();
  await page.waitForURL('**/submit?*');
  await expect(page.locator('main.cmp-page')).toHaveAttribute('aria-busy', 'true');
  await expect(title(page)).toHaveCount(0);
  release();
  await expect(title(page)).toHaveValue('');
  await title(page).fill('By the second person');
  await page.goBack();
  await expect(title(page)).toHaveCount(0);
  expect(await draftsHolding(page, 'By the second person')).toEqual([expect.stringContaining(`:${now}:draft-`)]);
  // Still marked to open for the first person.
  expect(await draftsHolding(page, words)).toEqual([`feddit-core.draft:${was}:draft-carried`]);
  expect(await draftsHolding(page, '"reopen":true')).toEqual([`feddit-core.draft:${was}:draft-carried`]);
  await other.close();
});
