import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// Open at source, first in the More menu of a post from another server, on its page and in its row, signed in or not
// (post/-ui/actions/menu-actions.ts sourceOf has the rule and its unit test).
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

type Seed = {
  password: string;
  suffix: string;
  people: { declared: string };
  communities: { open: { handle: string }; remote: { handle: string; host: string } };
  posts: { plain: string; remote: string };
};
let seed: Seed;
test.beforeAll(() => {
  seed = JSON.parse(
    execFileSync('node', ['packages/core/src/testing/seed-comm.ts', 'e2e'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
  ) as Seed;
});

const source = () => `https://${seed.communities.remote.host}/ap/post/${seed.posts.remote}`;
const more = (page: Page, title: string) => page.getByRole('button', { name: `More actions for ${title}`, exact: true });

/** Opens a post's menu, reads its items (Open at source has the right address), and closes it. */
async function items(page: Page, title: string) {
  await more(page, title).click();
  await expect(page.getByRole('menu')).toBeVisible();
  const words = await page.getByRole('menuitem').allTextContents();
  if (words.includes('Open at source'))
    await expect(page.getByRole('menuitem', { name: 'Open at source' })).toHaveAttribute('href', source());
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  return words;
}

const remotePost = () => `Remote post ${seed.suffix}`;
const plainPost = () => `Plain post ${seed.suffix}`;

test('signed out, a post from another server has a menu with Open at source; one from here has none', async ({ page }) => {
  const [remote, plain] = [remotePost(), plainPost()];
  // On a narrow phone too, the menu fits in the header.
  await page.setViewportSize({ width: 320, height: 640 });
  await gotoHydrated(page, `/post/${seed.posts.plain}`);
  await expect(more(page, plain)).toHaveCount(0);
  await gotoHydrated(page, `/post/${seed.posts.remote}`);
  expect(await items(page, remote)).toEqual(['Open at source']);
  const trigger = (await more(page, remote).boundingBox())!;
  expect(trigger.x + trigger.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoHydrated(page, `/c/${seed.communities.remote.handle}`);
  expect(await items(page, remote)).toEqual(['Open at source', 'Copy link']);
});

test('signed in, Open at source starts both menus and goes there', async ({ page }) => {
  const [remote, plain] = [remotePost(), plainPost()];
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${seed.people.declared}`, seed.password);
  await landed(page, '/');
  await gotoHydrated(page, `/c/${seed.communities.open.handle}`);
  expect(await items(page, plain)).toEqual(['Save', 'Copy link', 'Report', 'Block']);
  await gotoHydrated(page, `/c/${seed.communities.remote.handle}`);
  expect(await items(page, remote)).toEqual(['Open at source', 'Save', 'Copy link', 'Report', 'Block']);
  await gotoHydrated(page, `/post/${seed.posts.remote}`);
  expect(await items(page, remote)).toEqual(['Open at source', 'Save', 'Report', 'Block']);

  // A link: a modified click opens a new tab, a plain one goes there in this one.
  await page.context().route(source(), (route) => route.fulfill({ contentType: 'text/html', body: '<title>At home</title>' }));
  await more(page, remote).click();
  const item = page.getByRole('menuitem', { name: 'Open at source' });
  await expect(item).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc');
  const [tab] = await Promise.all([page.context().waitForEvent('page'), item.click({ modifiers: ['ControlOrMeta'] })]);
  await expect(tab).toHaveURL(source());
  await expect(page).toHaveURL(`/post/${seed.posts.remote}`);
  await more(page, remote).click();
  await item.click();
  await expect(page).toHaveURL(source());
});

test('without scripts Open at source is the first link under the post, signed out', async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await page.goto(`/post/${seed.posts.remote}`);
  const links = page.locator('.post-menu-fallback').getByRole('link');
  await expect(links).toHaveText(['Open at source']);
  await expect(links).toHaveAttribute('href', source());
  await page.goto(`/post/${seed.posts.plain}`);
  await expect(page.locator('.post-menu-fallback')).toHaveCount(0);
  await page.context().close();
});
