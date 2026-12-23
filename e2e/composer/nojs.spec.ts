import { expect, test, type Page } from '@playwright/test';
import { choose, composeIn, seed, type Seed, text } from './support.ts';

// The composer without JavaScript: a plain form post to /submit with every field in sight, in the page's order. What is
// filled in decides what the post is; it lands on its page, and a refusal comes back as a 303 to the form with the
// reason in the URL and everything that was typed kept.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.use({ javaScriptEnabled: false });

let world: Seed;
test.beforeAll(() => {
  world = seed();
});

async function signIn(page: Page, name: string) {
  await page.goto('/auth/password');
  await page.getByLabel('Email or handle').fill(`@${name}`);
  await page.getByLabel('Password', { exact: true }).fill(world.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/');
}

const link = (page: Page) => page.getByRole('textbox', { name: 'Link' });

test('a text post and a link post with text go out from the same form, and what needs scripts is not shown', async ({ page }) => {
  await signIn(page, world.people.poster);
  await page.goto('/submit');
  for (const name of ['Choose community', 'Drafts', 'Bold', 'Discard', 'Save draft', 'NSFW'])
    await expect(page.getByRole('button', { name })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Preview' })).toHaveCount(0);
  // In the page's order; Mux UI hides a checkbox's own input, so NSFW is asked for by itself.
  await expect(page.getByRole('checkbox', { name: 'NSFW' })).toBeAttached();
  const order = await page
    .locator('form.cmp :is(select, input, textarea)')
    .filter({ visible: true })
    .evaluateAll((fields) => fields.map((field) => field.getAttribute('name')));
  expect(order.filter((name) => name !== 'image' && name !== 'alt')).toEqual(['community', 'title', 'url', 'body']);

  await choose(page, world.communities.open.handle);
  await page.getByLabel('Title').fill('Posted without JavaScript');
  await text(page).fill('Line one\n\nLine **two**');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/post\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Posted without JavaScript');
  await expect(page.locator('.post-text strong')).toHaveText('two');

  await page.goto(composeIn(world.communities.open.handle));
  await page.getByLabel('Title').fill('A link without JavaScript');
  await link(page).fill('https://example.test/no-js');
  await text(page).fill('And why');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/post\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('link', { name: 'example.test' })).toHaveAttribute('href', 'https://example.test/no-js');
  await expect(page.locator('.post-text')).toHaveText('And why');

  await page.goto(composeIn(world.communities.open.handle));
  await page.getByLabel('Title').fill('Marked without JavaScript');
  await page.getByRole('checkbox', { name: 'NSFW' }).locator('xpath=ancestor::label[1]').click();
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/post\/[0-9a-f-]{36}$/);
  await expect(page.locator('main')).toContainText('NSFW');
});

test('a broken link comes back at its field with what was typed', async ({ page }) => {
  await signIn(page, world.people.poster);
  await page.goto(composeIn(world.communities.open.handle));
  await page.getByLabel('Title').fill('Broken');
  await link(page).fill('not a link');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/submit\?.*error=url\.invalid/);
  await expect(link(page)).toHaveValue('not a link');
  await expect(link(page)).toHaveAccessibleDescription(/Enter a full web address/);
});

test('a refusal comes back to the form by its reason, with what was typed', async ({ page }) => {
  await signIn(page, world.people.banned);
  // The list keeps it closed to someone it banned; the one a form starts in can be sent, and is refused.
  await page.goto(composeIn(world.communities.closed.handle));
  await page.getByLabel('Title').fill('Turned away');
  await text(page).fill('Still here\n\nafter the refusal');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/submit\?.*error=community\.banned/);
  await expect(page.getByRole('alert')).toHaveText('You are banned from this community.');
  await expect(page.getByLabel('Title')).toHaveValue('Turned away');
  await expect(text(page)).toHaveValue('Still here\n\nafter the refusal');
  await expect(page.getByRole('combobox', { name: 'Community' })).toHaveValue(world.communities.closed.id);
  // The community chosen is the one the rules aside shows.
  await expect(page.getByRole('complementary', { name: 'Community rules' })).toContainText(world.communities.closed.handle);
});

test('a long body is kept through a refusal, and the words are not in the URL', async ({ page }) => {
  await signIn(page, world.people.banned);
  // The list keeps it closed to someone it banned; the one a form starts in can be sent, and is refused.
  await page.goto(composeIn(world.communities.closed.handle));
  await page.getByLabel('Title').fill('Turned away again');
  // Far more than a URL carries.
  const long = Array.from({ length: 1_500 }, (_, index) => `line ${index} with a few words`).join('\n');
  await text(page).fill(long);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/submit\?.*error=community\.banned/);
  expect(page.url()).not.toContain('line');
  expect(page.url().length).toBeLessThan(300);
  await expect(text(page)).toHaveValue(long);
});

test('a refused edit comes back with what was typed over the saved post', async ({ page }) => {
  await signIn(page, world.people.poster);
  await page.goto('/submit');
  await choose(page, world.communities.open.handle);
  await page.getByLabel('Title').fill('Saved title');
  await text(page).fill('Saved body');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/post\/[0-9a-f-]{36}$/);
  const id = page.url().split('/').at(-1)!;

  await page.goto(`/submit?edit=${id}`);
  await expect(page.getByLabel('Title')).toHaveValue('Saved title');
  const tooLong = 'T'.repeat(201);
  const edited = Array.from({ length: 400 }, (_, index) => `edit ${index}`).join(' ');
  await page.getByLabel('Title').fill(tooLong);
  await text(page).fill(edited);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/\/submit\?.*error=title\.too_long/);
  expect(new URL(page.url()).searchParams.get('edit')).toBe(id);
  await expect(page.getByLabel('Title')).toHaveValue(tooLong);
  await expect(text(page)).toHaveValue(edited);
  // The saved post is untouched.
  await page.goto(`/post/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saved title');
});

test('the text beside a link is edited in the same form', async ({ page }) => {
  await signIn(page, world.people.poster);
  await page.goto(composeIn(world.communities.open.handle));
  await page.getByLabel('Title').fill('A link to edit');
  await link(page).fill('https://example.test/no-js-edit');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/post\/[0-9a-f-]{36}$/);
  await page.goto(`/submit?edit=${page.url().split('/').at(-1)}`);
  await expect(link(page)).toHaveValue('https://example.test/no-js-edit');
  await text(page).fill('Written afterwards');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/\/post\/[0-9a-f-]{36}$/);
  await expect(page.locator('.post-text')).toHaveText('Written afterwards');
  await expect(page.getByRole('link', { name: 'example.test' })).toHaveAttribute('href', 'https://example.test/no-js-edit');
});

test('someone else does not get the words from a refusal link', async ({ page, browser, baseURL }) => {
  await signIn(page, world.people.banned);
  // The list keeps it closed to someone it banned; the one a form starts in can be sent, and is refused.
  await page.goto(composeIn(world.communities.closed.handle));
  await page.getByLabel('Title').fill('Private title');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/submit\?.*error=community\.banned/);
  const link = page.url();
  await expect(page.getByLabel('Title')).toHaveValue('Private title');

  const other = await browser.newContext({ baseURL, javaScriptEnabled: false });
  const second = await other.newPage();
  await signIn(second, world.people.poster);
  await second.goto(link);
  await expect(second.getByLabel('Title')).toHaveValue('');
  await other.close();
});

test("a community's rules can be read without JavaScript", async ({ page }) => {
  await signIn(page, world.people.poster);
  await page.goto(`/submit?community=${world.communities.open.handle}`);
  const aside = page.getByRole('complementary', { name: 'Community rules' });
  await expect(aside.getByRole('heading', { level: 2 }).first()).toContainText(world.communities.open.handle);
  // A rule's title and its text are both on the page, not behind a control that needs scripts.
  await expect(aside.getByText('Be civil')).toBeVisible();
  await expect(aside.getByText('No harassment, slurs or')).toBeVisible();
  await expect(aside.getByText('Stay on topic')).toBeVisible();
});

test('a missing title comes back by its code, beside the field', async ({ page }) => {
  await signIn(page, world.people.poster);
  await page.goto('/submit');
  await choose(page, world.communities.open.handle);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/submit\?.*error=title\.required/);
  await expect(page.getByText('Add a title.')).toBeVisible();
});

test('signed out, the composer sends you to sign in and back', async ({ page }) => {
  await page.goto('/submit');
  await expect(page).toHaveURL(/\/auth\/sign-in\?redirect=%2Fsubmit/);
});

test('a post sent after the session ended goes to sign-in and back to a form with no refusal in it', async ({ page, context }) => {
  await signIn(page, world.people.poster);
  await page.goto('/submit');
  await choose(page, world.communities.open.handle);
  await page.getByLabel('Title').fill('Written while the session ended');
  await context.clearCookies();
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await page.waitForURL(/\/auth\/sign-in\?/);
  expect(page.url()).not.toMatch(/auth\.required|error/);
  // The password is a step on from the sign-in page; it carries the way back the same.
  await page.goto(`/auth/password?${new URLSearchParams({ redirect: new URL(page.url()).searchParams.get('redirect') ?? '' })}`);
  await page.getByLabel('Email or handle').fill(`@${world.people.poster}`);
  await page.getByLabel('Password', { exact: true }).fill(world.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(/\/submit$/);
  // The form again, with nothing refused and no message.
  await expect(page.getByRole('heading', { level: 1, name: 'Create post' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
