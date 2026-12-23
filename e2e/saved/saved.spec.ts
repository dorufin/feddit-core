import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { expectAccessible, landed, signIn, signOut } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// Saved posts end to end on the lane database: the Saved page (newest save first, two pages, a removed
// post left out, axe), Unsave in place with focus and an announcement, a failed Unsave, Save in the post
// page's More menu and in a feed row's menu, a second account that sees and changes none of it, the same forms with
// scripts off, and targets of at least 24px on a phone. The steps share one seed and run in order.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });

type Seed = {
  password: string;
  suffix: string;
  owner: string;
  other: string;
  community: string;
  posts: { saved: string[]; removed: string; unsaved: string[] };
};

let seed: Seed;
test.beforeAll(() => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-saves.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  seed = JSON.parse(out) as Seed;
});

const title = (n: number) => `Saved ${seed.suffix} ${String(n).padStart(2, '0')}`;
const rows = (page: Page) => page.locator('.saved-list > li');
const titleLinks = (page: Page) => page.locator('.saved-list .pb-post__title a');
const titles = (page: Page) => titleLinks(page).allTextContents();
/** The post page's More menu in its view header (post-menu.tsx). */
const postMenu = (page: Page) => page.getByRole('navigation', { name: 'Page' }).getByRole('button', { name: /^More actions for / });
/** Opens the post page's More menu and reads its Save item: Save, or Saved (named "Saved, Unsave") once saved. */
async function saveItem(page: Page) {
  await postMenu(page).click();
  return page.getByRole('menuitem', { name: /^(Save|Saved, Unsave)$/ });
}
/** The byline's Saved marker, on the post page or in a feed row. */
const marker = (scope: Page | Locator) => scope.locator('.pb-post__meta .pb-saved-marker');
/** The confirm motions running now on an element's icon (confirm-motion.css). */
const moves = (target: Locator) =>
  target
    .locator('svg')
    .first()
    .evaluate((icon) => icon.getAnimations().map((animation) => (animation as CSSAnimation).animationName));

async function signedIn(page: Page, name: string) {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${name}`, seed.password);
  await landed(page, '/');
}

/** A context signed in as `name`, with or without scripts. */
async function contextFor(browser: Browser, baseURL: string, name: string, javaScriptEnabled = true) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await signedIn(page, name);
  if (javaScriptEnabled) return { context, page };
  const cookies = await context.cookies();
  const quiet = await browser.newContext({ baseURL, javaScriptEnabled: false });
  await quiet.addCookies(cookies);
  await context.close();
  return { context: quiet, page: await quiet.newPage() };
}

test('a signed-out visitor is sent to sign in and back', async ({ page }) => {
  await page.goto('/saved');
  await expect(page).toHaveURL(/\/auth\/sign-in\?redirect=%2Fsaved$/);
});

test('the Saved page: newest save first, a removed post left out, two pages, no axe violations', async ({ page }) => {
  await signedIn(page, seed.owner);
  await page.getByRole('link', { name: 'Saved', exact: true }).first().click();
  await landed(page, '/saved');
  await expect(page.getByRole('heading', { level: 1, name: 'Saved' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Saved', exact: true }).first()).toHaveAttribute('aria-current', 'page');
  // The loading view shows the same h1 after 150 ms, so wait on the loaded rows rather than the heading.
  await expect(titleLinks(page)).toHaveText(Array.from({ length: 20 }, (_, i) => title(21 - i)));
  await expect(page.getByText(title(22))).toHaveCount(0);
  expect(await page.content()).not.toContain(seed.posts.removed);
  await expectAccessible(page);

  await page.getByRole('link', { name: 'Older saves' }).click();
  await landed(page, /\/saved\?cursor=/);
  await expect.poll(() => titles(page)).toEqual([title(1)]);
  await expect(page.getByRole('link', { name: 'Older saves' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Newest saves' }).click();
  await landed(page, '/saved');
  await expect.poll(async () => (await titles(page)).length).toBe(20);

  // A hand-edited address is the first page, never an error page.
  for (const search of ['?cursor=123', `?cursor=${'a'.repeat(401)}`, '?cursor=%7B%7D', '?error=1']) {
    const response = await page.goto(`/saved${search}`);
    expect(response?.status()).toBe(200);
    expect(await titles(page)).toHaveLength(20);
  }
});

test('Unsave removes the row in place, moves focus to the next title and says so; a failure keeps the row', async ({ page }) => {
  await signedIn(page, seed.owner);
  await gotoHydrated(page, '/saved');

  // A failed request: the row and the focus stay, and the row says what went wrong.
  await page.route('**/saved', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()));
  const unsave20 = page.getByRole('button', { name: `Unsave ${title(20)}` });
  await unsave20.focus();
  await page.keyboard.press('Enter');
  await expect(
    rows(page)
      .filter({ hasText: title(20) })
      .getByRole('alert'),
  ).toHaveText('Not removed from Saved. Try again.');
  await expect(unsave20).toBeFocused();
  await page.unroute('**/saved');

  await unsave20.focus();
  await page.keyboard.press('Enter');
  await expect(rows(page).filter({ hasText: title(20) })).toHaveCount(0);
  await expect(page.getByRole('link', { name: title(19), exact: true })).toBeFocused();
  await expect(page.locator('.saved-posts > [role="status"]')).toHaveText('Removed from Saved.');

  // The last row's Unsave sends focus to the one before it.
  const last = (await titles(page)).at(-1)!;
  const before = (await titles(page)).at(-2)!;
  await page.getByRole('button', { name: `Unsave ${last}` }).click();
  await expect(page.getByRole('link', { name: before, exact: true })).toBeFocused();

  await page.reload();
  await landed(page, '/saved');
  expect(await titles(page)).not.toContain(title(20));
});

test('Save in the post page’s More menu: the trigger is busy, then shows the bookmark, the byline says Saved, the menu reads Saved, and the post is first on the Saved page', async ({
  page,
}) => {
  await signedIn(page, seed.owner);
  const postId = seed.posts.unsaved[0]!;
  await gotoHydrated(page, `/post/${postId}`);
  let release = () => {};
  let posts = 0;
  await page.route('**/saved', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    posts += 1;
    await new Promise<void>((resolve) => (release = resolve));
    await route.continue();
  });
  await expect(postMenu(page)).toHaveAccessibleName(`More actions for ${title(23)}`);
  await expect(marker(page)).toHaveCount(0);
  await (await saveItem(page)).click();
  // The menu closes and gives focus back to its trigger, which is busy while the save is out.
  await expect(postMenu(page)).toBeFocused();
  await expect(postMenu(page)).toHaveAttribute('aria-busy', 'true');
  // A second press while the first is out opens nothing and sends nothing more.
  await postMenu(page).click({ force: true });
  await expect(page.getByRole('menu')).toHaveCount(0);
  release();
  // The spinner gives way to the filled bookmark, which drops in, and goes back to the ellipsis after a moment.
  await expect(postMenu(page)).toHaveAttribute('data-confirm', 'on');
  await expect(postMenu(page)).not.toHaveAttribute('aria-busy');
  await expect(postMenu(page).locator('.lucide-bookmark')).toHaveAttribute('fill', 'currentColor');
  // The polite status says it, for screen readers only; no toast.
  await expect(page.locator('.post-menu ~ [role="status"].pb-sr')).toHaveText('Saved.');
  await expect(page.locator('.muxui-toast')).toHaveCount(0);
  // The byline's marker appears with the same motion.
  await expect(marker(page)).toContainText('Saved');
  await expect.poll(() => moves(marker(page))).toEqual(['pb-confirm-on']);
  await expect(postMenu(page).locator('.lucide-ellipsis')).toBeVisible();
  await expect(postMenu(page)).not.toHaveAttribute('data-confirm');
  expect(posts).toBe(1);
  await expect(await saveItem(page)).toHaveAccessibleName('Saved, Unsave');
  await expect(page.getByRole('menuitem', { name: 'Saved, Unsave' })).toHaveText('Saved');
  await page.keyboard.press('Escape');
  await page.unroute('**/saved');
  // Loaded again, the marker is there from the server, still.
  await gotoHydrated(page, `/post/${postId}`);
  await expect(marker(page)).toContainText('Saved');
  expect(await moves(marker(page))).toEqual([]);

  await gotoHydrated(page, '/saved');
  expect((await titles(page))[0]).toBe(title(23));
});

test('Save in a feed row’s menu, then Saved unsaves from the same menu: the trigger and the byline answer, a refusal toasts', async ({
  page,
}) => {
  await signedIn(page, seed.owner);
  // The Subscribed feed holds only the seeded community, so the post is on its first page.
  await gotoHydrated(page, '/subscribed?sort=new');
  const row = page.locator('.feed-list > li').filter({ hasText: title(24) });
  const more = row.getByRole('button', { name: `More actions for ${title(24)}` });
  const status = row.locator('[role="status"].pb-sr');
  await more.click();
  await page.getByRole('menuitem', { name: 'Save', exact: true }).click();
  await expect(more).toHaveAttribute('data-confirm', 'on');
  await expect(status).toHaveText('Saved.');
  await expect(marker(row)).toContainText('Saved');
  await expect(page.locator('.muxui-toast')).toHaveCount(0);
  await expect(more).not.toHaveAttribute('data-confirm');
  await more.click();
  await page.getByRole('menuitem', { name: 'Saved, Unsave' }).click();
  await expect(more).toHaveAttribute('data-confirm', 'off');
  await expect(status).toHaveText('Removed from Saved.');
  await expect(marker(row)).toHaveCount(0);

  // A refusal comes in a toast, leaves the item as it was and plays nothing.
  await expect(more).not.toHaveAttribute('data-confirm');
  await page.route('**/saved', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'auth.required' }) })
      : route.fallback(),
  );
  await more.click();
  await page.getByRole('menuitem', { name: 'Save', exact: true }).click();
  await expect(page.locator('.muxui-toast').getByRole('alert')).toContainText('Sign in to save posts.');
  await expect(more).not.toHaveAttribute('aria-busy');
  await expect(more).not.toHaveAttribute('data-confirm');
  await expect(marker(row)).toHaveCount(0);
  await more.click();
  await expect(page.getByRole('menuitem', { name: 'Save', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.unroute('**/saved');
});

test('a second account sees none of the first account’s saves and cannot remove them', async ({ browser, baseURL }) => {
  const { context, page } = await contextFor(browser, baseURL!, seed.other);
  await gotoHydrated(page, '/saved');
  await expect(page.getByRole('heading', { name: "You haven't saved any posts yet." })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to Home', exact: true })).toBeVisible();
  await expectAccessible(page);
  // The post page reads this account's own state: Save, not Unsave.
  await gotoHydrated(page, `/post/${seed.posts.saved[0]}`);
  await expect(await saveItem(page)).toHaveText('Save');
  await page.keyboard.press('Escape');
  // Unsaving the first account's post as this account changes only this account's (absent) save.
  // The browser's own fetch, as the enhanced controls post (it carries the session cookie).
  const answer = await page.evaluate(async (postId) => {
    const response = await fetch('/saved', {
      method: 'POST',
      body: new URLSearchParams({ intent: 'unsave', postId }),
      headers: { accept: 'application/json' },
    });
    return response.json();
  }, seed.posts.saved[0]!);
  expect(answer).toEqual({ saved: false });

  // This account's one save, unsaved on its Saved page: the empty state follows, and focus is on its link.
  await gotoHydrated(page, `/post/${seed.posts.saved[2]}`);
  await (await saveItem(page)).click();
  await expect(page.locator('.post-menu ~ [role="status"].pb-sr')).toHaveText('Saved.');
  await gotoHydrated(page, '/saved');
  expect(await titles(page)).toEqual([title(3)]);
  await page.getByRole('button', { name: `Unsave ${title(3)}` }).click();
  await expect(page.getByRole('heading', { name: "You haven't saved any posts yet." })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to Home', exact: true })).toBeFocused();
  await expect(page.locator('.saved-posts > [role="status"]')).toHaveText('Removed from Saved.');
  await context.close();

  // The first account's saves are still there.
  const owner = await contextFor(browser, baseURL!, seed.owner);
  await gotoHydrated(owner.page, `/post/${seed.posts.saved[0]}`);
  await expect(await saveItem(owner.page)).toHaveAccessibleName('Saved, Unsave');
  await gotoHydrated(owner.page, `/post/${seed.posts.saved[2]}`);
  await expect(await saveItem(owner.page)).toHaveAccessibleName('Saved, Unsave');
  await owner.context.close();
});

test('with scripts off, Save and Unsave are plain forms that come back to their page', async ({ browser, baseURL }) => {
  const { context, page } = await contextFor(browser, baseURL!, seed.owner, false);
  const postId = seed.posts.unsaved[1]!;
  await page.goto(`/post/${postId}`);
  await expect(marker(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/post/${postId}$`));
  await expect(page.getByRole('button', { name: 'Saved, Unsave', exact: true })).toBeVisible();
  // The byline's marker comes with the page, from the server.
  await expect(marker(page)).toContainText('Saved');

  await page.goto('/saved');
  expect((await titles(page))[0]).toBe(title(24));
  await page.getByRole('button', { name: `Unsave ${title(24)}` }).click();
  await expect(page).toHaveURL(/\/saved$/);
  expect(await titles(page)).not.toContain(title(24));
  await context.close();
});

test('on a phone, Unsave and the post’s More menu are at least 24px targets and Saved is in the menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page, seed.owner);
  await gotoHydrated(page, '/saved');
  const unsave = rows(page)
    .first()
    .getByRole('button', { name: /^Unsave / });
  const box = (await unsave.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
  await gotoHydrated(page, `/post/${seed.posts.saved[0]}`);
  const control = (await postMenu(page).boundingBox())!;
  expect(Math.min(control.width, control.height)).toBeGreaterThanOrEqual(24);
  // The phone reaches Saved through the drawer's navigation.
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const saved = page.getByRole('dialog', { name: 'Navigation' }).getByRole('link', { name: 'Saved', exact: true });
  await expect(saved).toBeVisible();
  const entry = (await saved.boundingBox())!;
  expect(entry.height).toBeGreaterThanOrEqual(24);
});

/** What the browser does when the person comes back to a tab (headless pages are always "visible", so hide it first). */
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

test('a feed row’s own Save is the account’s: a second press waits, and another account in another tab sees its own state', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ baseURL });
  const stale = await context.newPage();
  await signedIn(stale, seed.owner);
  // The Subscribed feed holds only the seeded community, so the post is on its first page.
  await gotoHydrated(stale, '/subscribed?sort=new');
  const row = stale.locator('.feed-list > li').filter({ hasText: title(25) });
  const more = row.getByRole('button', { name: `More actions for ${title(25)}` });

  // While the save is out the trigger is busy and opens nothing, and nothing more is sent.
  let posts = 0;
  let release = () => {};
  await stale.route('**/saved', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    posts += 1;
    await new Promise<void>((resolve) => (release = resolve));
    await route.continue();
  });
  await more.click();
  await stale.getByRole('menuitem', { name: 'Save', exact: true }).click();
  await expect(more).toHaveAttribute('aria-busy', 'true');
  await more.click({ force: true });
  await expect(stale.getByRole('menu')).toHaveCount(0);
  release();
  await expect(row.locator('[role="status"].pb-sr')).toHaveText('Saved.');
  expect(posts).toBe(1);
  await stale.unroute('**/saved');

  // Another tab signs in as the second account; the first tab, shown again, loads that account's data.
  const other = await context.newPage();
  await signOut(other);
  await gotoHydrated(other, '/auth/sign-in');
  await signIn(other, `@${seed.other}`, seed.password);
  await landed(other, '/');
  // The second account joins the community, so its Subscribed feed has the same row.
  await gotoHydrated(other, `/c/${seed.community}`);
  await other.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(other.getByRole('button', { name: 'Joined' })).toBeVisible();
  await expect.poll(() => other.evaluate(() => localStorage.getItem('pb-viewer'))).not.toBe('');
  await showAgain(stale);
  await expect(stale.getByRole('banner').getByRole('button', { name: `Account: ${seed.other}` })).toBeAttached();
  await more.click();
  await expect(stale.getByRole('menuitem', { name: 'Save', exact: true })).toBeVisible();
  await expect(stale.getByRole('menuitem', { name: 'Saved, Unsave' })).toHaveCount(0);
  await context.close();
});

test('emptying a later page points to the newest saves, not to an empty account', async ({ page }) => {
  await signedIn(page, seed.owner);
  await gotoHydrated(page, '/saved');
  await page.getByRole('link', { name: 'Older saves' }).click();
  await landed(page, /\/saved\?cursor=/);
  // The address changes before the later page is drawn: until Newest saves shows, the rows are still the first page's.
  await expect(page.getByRole('link', { name: 'Newest saves' })).toBeVisible();
  await expect(rows(page).first()).toBeVisible();
  // One at a time: each row leaves once its answer is in, and the rows below move up then.
  for (const name of await titles(page)) {
    await page.getByRole('button', { name: `Unsave ${name}` }).click();
    await expect(page.getByRole('button', { name: `Unsave ${name}` })).toHaveCount(0);
  }
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Newest saves' })).toBeFocused();
  await expect(page.getByRole('heading', { name: "You haven't saved any posts yet." })).toHaveCount(0);
  await expect(page.locator('.saved-posts').getByRole('link', { name: 'Go to Home' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No more saves on this page' })).toBeVisible();
  // As the server draws it, too.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No more saves on this page' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Newest saves' })).toBeVisible();
  await expectAccessible(page);
});

test('two Unsaves at once both leave the list, and focus lands on a row that stays', async ({ page }) => {
  await signedIn(page, seed.owner);
  await gotoHydrated(page, '/saved');
  const [first, second, third] = await titles(page);
  const held: (() => void)[] = [];
  await page.route('**/saved', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await new Promise<void>((resolve) => held.push(resolve));
    await route.continue();
  });
  await page.getByRole('button', { name: `Unsave ${first}` }).click();
  await page.getByRole('button', { name: `Unsave ${second}` }).click();
  await expect.poll(() => held.length).toBe(2);
  held[0]!();
  await expect(rows(page).filter({ hasText: first! })).toHaveCount(0);
  // The second press keeps its focus while its own request is out.
  await expect(page.getByRole('button', { name: `Unsave ${second}` })).toBeFocused();
  held[1]!();
  await expect(rows(page).filter({ hasText: second! })).toHaveCount(0);
  await expect(rows(page).filter({ hasText: first! })).toHaveCount(0);
  await expect(page.getByRole('link', { name: third!, exact: true })).toBeFocused();
  await page.unroute('**/saved');
});

test('with scripts off, a feed row’s Save is a plain form that comes back to the same feed address', async ({ browser, baseURL }) => {
  const { context, page } = await contextFor(browser, baseURL!, seed.owner, false);
  const control = (name: string) => page.getByRole('button', { name: new RegExp(`^(Save|Unsave) ${name}$`) });
  // Whichever the post's state is now, the form turns it and lands on the address it was sent from.
  const turn = async (address: string, name: string) => {
    await page.goto(address);
    const before = (await control(name).getAttribute('aria-label'))!;
    await control(name).click();
    await expect(page).toHaveURL(address);
    await expect(control(name)).toHaveAccessibleName(before.startsWith('Save') ? `Unsave ${name}` : `Save ${name}`);
  };
  await turn('/subscribed?sort=new', title(25));
  await turn('/subscribed?sort=new', title(25));

  // A later page of the feed, its cursor and all.
  await page.goto('/subscribed?sort=new');
  await page.getByRole('link', { name: 'Next page' }).click();
  const later = page.url().slice(baseURL!.length);
  expect(later).toContain('cursor=');
  const name = (await page.locator('.feed-list .pb-post__title a').first().textContent())!;
  await turn(later, name);
  await turn(later, name);
  await context.close();

  // With scripts, once hydrated, the menu is the one way to Save.
  const { context: live, page: hydrated } = await contextFor(browser, baseURL!, seed.owner);
  await gotoHydrated(hydrated, '/subscribed?sort=new');
  const row = hydrated.locator('.feed-list > li').filter({ hasText: title(25) });
  await expect(row.getByRole('button', { name: new RegExp(`^(Save|Unsave) ${title(25)}$`) })).toHaveCount(0);
  await expect(row.getByRole('button', { name: `More actions for ${title(25)}` })).toBeEnabled();

  // A feed's address can be long (a remote community's handle and host, a cursor): the form still comes back to it.
  const long = `/subscribed?sort=new&cursor=${'a'.repeat(400)}&from=${'b'.repeat(200)}`;
  await Promise.all([
    hydrated.waitForURL((url) => url.searchParams.get('cursor')?.length === 400 && !url.searchParams.has('error')),
    hydrated.evaluate(
      ({ postId, back }) => {
        const form = Object.assign(document.createElement('form'), { method: 'post', action: '/saved' });
        for (const [name, value] of Object.entries({ intent: 'unsave', postId, back }))
          form.append(Object.assign(document.createElement('input'), { type: 'hidden', name, value }));
        document.body.append(form);
        form.submit();
      },
      { postId: seed.posts.unsaved[2]!, back: long },
    ),
  ]);
  await live.close();
});

test('a feed row’s corner is the same before and after the page hydrates, and a press on it before does nothing', async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await contextFor(browser, baseURL!, seed.owner);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() === 'script') await gate;
    await route.continue();
  });
  const saves: string[] = [];
  page.on('request', (request) => request.method() === 'POST' && request.url().endsWith('/saved') && saves.push(request.url()));

  await page.goto('/subscribed?sort=new', { waitUntil: 'commit' });
  const row = page.locator('.feed-list > li').filter({ hasText: title(25) });
  const more = row.getByRole('button', { name: `More actions for ${title(25)}`, exact: true });
  /** What the row's corner shows: its controls' names, boxes and glyphs. */
  const corner = () =>
    row.locator('.pb-post__corner :is(button, a)').evaluateAll((controls) =>
      controls
        .filter((control) => control.checkVisibility())
        .map((control) => {
          const { x, y, width, height } = control.getBoundingClientRect();
          return { name: control.getAttribute('aria-label'), box: [x, y, width, height], glyph: control.querySelector('svg')?.innerHTML };
        }),
    );
  await expect(more).toBeDisabled();
  // The Save form is for no scripts: neither drawn nor in the accessibility tree here.
  await expect(row.getByRole('button', { name: /^(Save|Unsave) / })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const starting = await corner();
  expect(starting.map(({ name }) => name)).toEqual([`More actions for ${title(25)}`]);
  const { x, y, width, height } = (await more.boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
  expect(await page.evaluate(() => document.documentElement.dataset.hydrated)).toBeUndefined();

  release();
  await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
  await expect(more).toBeEnabled();
  expect(await corner()).toEqual(starting);
  await expect(page).toHaveURL('/subscribed?sort=new');
  await expect(page.getByRole('menu')).toHaveCount(0);
  expect(saves).toEqual([]);
  await context.close();
});
