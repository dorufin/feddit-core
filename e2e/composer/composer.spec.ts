import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { expectAccessible } from '../auth/support.ts';
import { postedEarlier } from '../support/posted-earlier.ts';
import { gotoHydrated, recordConsole } from '../support/route-marker.ts';
import { siteName } from '../support/site-name.ts';
import { choose, composeIn, pill, post, published, seed, type Seed, signedIn, text, title } from './support.ts';

// Create post as a page, on the built server and the lane database: writing and its tools, what is refused and where it
// is said, and the author's edit. The chooser, what is attached, drafts and leaving, the phone, the form without
// scripts, uploads and the payload have their own specs.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

let world: Seed;
let poster: BrowserContext;
let moderator: BrowserContext;
let unverified: BrowserContext;
let banned: BrowserContext;

test.beforeAll(async ({ browser, baseURL }) => {
  world = seed();
  const { password, people } = world;
  [poster, moderator, unverified, banned] = (await Promise.all(
    [people.poster, people.moderator, people.unverified, people.banned].map((name) => signedIn(browser, baseURL!, name, password)),
  )) as [BrowserContext, BrowserContext, BrowserContext, BrowserContext];
});
test.afterAll(async () => {
  await Promise.all([poster, moderator, unverified, banned].map((context) => context.close()));
});

/** Create post in the open community, hydrated. */
async function start(context: BrowserContext, handle = world.communities.open.handle) {
  const page = await context.newPage();
  await gotoHydrated(page, composeIn(handle));
  return page;
}

/** Posts `words` under `name` and gives the post's id. */
async function publish(page: Page, name: string, words: string) {
  await title(page).fill(name);
  await text(page).fill(words);
  await post(page).click();
  await page.waitForURL(published);
  return page.url().split('/').at(-1)!;
}

test('the page hydrates clean, is named, and passes axe empty, written and refused, in light and dark, wide and on a phone', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const looks = (['light', 'dark'] as const).flatMap((colorScheme) => [
    { colorScheme, viewport: { width: 1440, height: 900 } },
    { colorScheme, viewport: { width: 390, height: 844 } },
  ]);
  for (const look of looks) {
    const context = await browser.newContext({ baseURL, ...look, storageState: await poster.storageState() });
    const page = await context.newPage();
    const log = recordConsole(page);
    await gotoHydrated(page, '/submit');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create post');
    await expect(page).toHaveTitle(`Create post \u00b7 ${await siteName(page)}`);
    await expectAccessible(page);
    await text(page).fill('Words without a title');
    await post(page).click();
    await expect(page.getByRole('alert')).toHaveCount(2);
    await expectAccessible(page);
    await choose(page, world.communities.open.handle);
    await title(page).fill('And a title');
    await expectAccessible(page);
    expect(log.hydrationProblems()).toEqual([]);
    await context.close();
  }
});

test('what is wrong is said at each field at once, and the first of them has the focus', async () => {
  const page = await poster.newPage();
  await gotoHydrated(page, '/submit');
  await text(page).fill('Only the text');
  await post(page).click();
  await expect(pill(page)).toHaveAccessibleDescription('Choose a community to post in.');
  await expect(title(page)).toHaveAccessibleDescription('Add a title.');
  await expect(title(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(pill(page)).toBeFocused();
  // Each goes as its own field is put right.
  await title(page).fill('A title');
  await expect(title(page)).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('alert')).toHaveText(['Choose a community to post in.']);
  await choose(page, world.communities.open.handle);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.close();
});

test('the title counts only near its limit, and it and the text say when they are too long', async () => {
  const page = await start(poster);
  await title(page).fill('x'.repeat(160));
  await expect(page.getByText('/ 200')).toHaveCount(0);
  await title(page).fill('x'.repeat(161));
  await expect(title(page)).toHaveAccessibleDescription('161 / 200');
  await title(page).fill('x'.repeat(201));
  await expect(title(page)).toHaveAccessibleDescription('201 / 200 The title can have up to 200 characters.');
  await text(page).fill('w'.repeat(50_001));
  await expect(text(page)).toHaveAccessibleDescription('The text is too long. Posts can have up to 50,000 characters.');
  await post(page).click();
  await expect(title(page)).toBeFocused();
  expect(page.url()).toContain('/submit');
  await page.close();
});

test('the tools put Markdown at the selection, with shortcuts, Undo still works, and Enter with Command or Ctrl posts', async () => {
  const page = await start(poster);
  const area = text(page);
  await area.fill('make this bold');
  await area.evaluate((area: HTMLTextAreaElement) => area.setSelectionRange(5, 9));
  await page.getByRole('button', { name: 'Bold' }).click();
  await expect(area).toHaveValue('make **this** bold');
  // The browser's own Undo, not just the field's value, takes the edit back.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(area).toHaveValue('make this bold');
  await area.evaluate((area: HTMLTextAreaElement) => area.setSelectionRange(0, 4));
  await page.keyboard.press('ControlOrMeta+i');
  await expect(area).toHaveValue('*make* this bold');
  await area.fill('');
  await page.getByRole('button', { name: 'Spoiler block' }).click();
  await expect(area).toHaveValue('::: spoiler Spoiler\n\n:::');
  await area.fill('Sent by the keys');
  await title(page).fill('Posted with a shortcut');
  // Enter alone is no line break in a title, and posts nothing.
  await title(page).press('Enter');
  await expect(title(page)).toHaveValue('Posted with a shortcut');
  await area.press('ControlOrMeta+Enter');
  await page.waitForURL(published);
  await expect(page.locator('.post-text')).toHaveText('Sent by the keys');
  await page.close();
});

test('Create post starts in the community one came from, and after posting Back returns there', async () => {
  const page = await poster.newPage();
  const { open } = world.communities;
  await gotoHydrated(page, `/c/${open.handle}`);
  await page.getByRole('banner').getByRole('link', { name: 'Create post' }).click();
  await page.waitForURL('**/submit?*');
  await expect(pill(page)).toHaveAccessibleName(`Community: ${open.handle}`);
  await publish(page, 'From the community', 'Words');
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/c/${open.handle}$`));
  await page.close();
});

test('a refusal is said by its reason over the writing, and what was written stays', async () => {
  const page = await start(unverified);
  await title(page).fill('Refused');
  await text(page).fill('Kept through the refusal');
  await post(page).click();
  await expect(page.getByRole('alert')).toContainText('Confirm your email address before you post.');
  await expect(title(page)).toHaveValue('Refused');
  await expect(text(page)).toHaveValue('Kept through the refusal');
  await expect(post(page)).toBeEnabled();
  await page.close();
});

test('a community that does not take the post says why before anything is sent, and the server refuses it by the same reason', async () => {
  const { staff, closed } = world.communities;
  for (const [context, { id, handle }, message, error] of [
    [poster, staff, 'Only the moderators of this community can post in it.', 'community.posting_restricted'],
    [banned, closed, 'You are banned from this community.', 'community.banned'],
  ] as const) {
    const page = await start(context, handle);
    await expect(page.getByRole('alert')).toHaveText(message);
    await expect(post(page)).toBeDisabled();
    const answer = await page.evaluate(async (id) => {
      const form = new FormData();
      form.set('community', id);
      form.set('title', 'Sneaking in');
      const response = await fetch('/submit', { method: 'POST', body: form, headers: { accept: 'application/json' } });
      return { status: response.status, body: (await response.json()) as unknown };
    }, id);
    expect(answer).toEqual({ status: 400, body: { error } });
    await page.close();
  }
});

test('a post that fails on the way leaves the form as it was for another try, and one press posts once', async () => {
  const page = await start(poster);
  await title(page).fill('Sent on the third try');
  await text(page).fill('Kept through the failures');
  /** Answers the next post to /submit with `answer`; later ones go through. */
  const failNext = (answer: (route: Route) => Promise<void>) => page.route('**/submit', answer, { times: 1 });
  await failNext((route) => route.abort('connectionfailed'));
  await post(page).click();
  await expect(page.getByRole('alert')).toHaveText('The server could not be reached. Check your connection and try again.');
  await failNext((route) => route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Bad gateway</h1>' }));
  await post(page).click();
  await expect(page.getByRole('alert')).toHaveText('Something went wrong. Try again.');
  await expect(text(page)).toHaveValue('Kept through the failures');

  // Held on its way: neither the button nor the shortcut sends it again.
  let sent = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/submit', async (route) => {
    sent++;
    await gate;
    await route.continue();
  });
  await post(page).click();
  await text(page).press('ControlOrMeta+Enter');
  await expect(page.locator('form.cmp')).toHaveAttribute('aria-busy', 'true');
  release();
  await page.waitForURL(published);
  expect(sent).toBe(1);
  await page.close();
});

test('editing: the same page without a chooser or drafts, Preview already as it will be published, and Save changes', async () => {
  const page = await start(poster);
  // The post's About panel is in the rail, which shows from 1289px (side-state.ts WIDE_AT).
  await page.setViewportSize({ width: 1440, height: 900 });
  const id = await publish(page, 'Before the edit', 'First[^1] version.\n\n[^1]: The note.');
  postedEarlier('post', id);
  await page
    .getByRole('navigation', { name: 'Page' })
    .getByRole('button', { name: /^More actions for / })
    .click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await page.waitForURL(/\/submit\?edit=/);
  await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
  await expect(page).toHaveTitle(`Edit post \u00b7 ${await siteName(page)}`);
  await expect(title(page)).toHaveValue('Before the edit');
  await expect(text(page)).toHaveValue('First[^1] version.\n\n[^1]: The note.');
  await expect(page.getByText(`Editing a post in !${world.communities.open.handle}`)).toBeVisible();
  for (const gone of ['Drafts', 'Save draft', 'Discard', 'Image']) await expect(page.getByRole('button', { name: gone })).toHaveCount(0);
  await expect(pill(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', `/post/${id}`);
  await title(page).fill('After the edit');
  await text(page).fill('Second[^1] version.\n\n[^1]: Another note.');
  await page.getByRole('radio', { name: 'Preview' }).click();
  const previewed = await page.locator('.cmp__preview .pb-prose').innerHTML();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(published);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('After the edit');
  await expect(page.getByRole('complementary', { name: 'About this post' })).toContainText('Edited');
  expect(await page.locator('.post-text').innerHTML()).toBe(previewed);
  await page.close();
});

test('editing a link post changes its link and the text beside it, which can also be emptied', async () => {
  const page = await start(poster);
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await page.keyboard.type('https://example.test/first');
  await page.keyboard.press('Enter');
  const id = await publish(page, 'A link to edit', 'Why it matters');
  await gotoHydrated(page, `/submit?edit=${id}`);
  await expect(text(page)).toHaveValue('Why it matters');
  await text(page).fill('Why it **still** matters');
  await page.getByRole('button', { name: 'Remove the link' }).click();
  // A link post keeps a link: the field stands open for another.
  await expect(page.getByRole('textbox', { name: 'Link' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'No link' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('alert')).toHaveText('Add the address of the link.');
  await page.getByRole('textbox', { name: 'Link' }).fill('https://example.test/second');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(published);
  await expect(page.getByRole('link', { name: 'example.test' })).toHaveAttribute('href', 'https://example.test/second');
  await expect(page.locator('.post-text strong')).toHaveText('still');
  await gotoHydrated(page, `/submit?edit=${id}`);
  await text(page).fill('');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(published);
  await expect(page.getByRole('link', { name: 'example.test' })).toHaveAttribute('href', 'https://example.test/second');
  await expect(page.locator('.post-text')).toHaveCount(0);
  await page.close();
});

test('only the author can open the edit form', async () => {
  const author = await start(poster);
  const id = await publish(author, 'Not yours to edit', '');
  await author.close();
  const other = await moderator.newPage();
  await gotoHydrated(other, `/submit?edit=${id}`);
  await expect(other.getByRole('alert')).toHaveText('Only the author can edit this post.');
  await expect(title(other)).toHaveCount(0);
  await gotoHydrated(other, '/submit?edit=0192f5a0-1234-7abc-8def-0123456789ab');
  await expect(other.getByRole('alert')).toHaveText('This post no longer exists.');
  await other.close();
});

test('an edit is of the post the body names, and the authority check is on that post', async () => {
  const [mine, theirs] = [await start(poster), await start(moderator)];
  const own = await publish(mine, 'Mine to edit', 'Words');
  const other = await publish(theirs, 'Someone else owns this', 'Words');
  const send = (query: string, body: string, title: string) =>
    mine.evaluate(
      async ([query, body, title]) => {
        const form = new FormData();
        form.set('edit', body!);
        form.set('title', title!);
        form.set('body', 'Changed');
        const response = await fetch(`/submit?edit=${query}`, { method: 'POST', body: form, headers: { accept: 'application/json' } });
        return { status: response.status, body: (await response.json()) as unknown };
      },
      [query, body, title],
    );
  // The address names someone else's post, the body the poster's own: the body's is edited.
  expect(await send(other, own, 'Edited by its body id')).toEqual({ status: 200, body: { redirect: `/post/${own}` } });
  // The reverse: the post written is someone else's, and it is refused for that post.
  expect(await send(own, other, 'Taken over')).toEqual({ status: 400, body: { error: 'post.author_required' } });
  await mine.goto(`/post/${own}`);
  await expect(mine.getByRole('heading', { level: 1 })).toHaveText('Edited by its body id');
  await mine.goto(`/post/${other}`);
  await expect(mine.getByRole('heading', { level: 1 })).toHaveText('Someone else owns this');
  await mine.close();
  await theirs.close();
});
