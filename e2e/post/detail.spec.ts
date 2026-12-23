import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { SUPPORTED_LOCALES } from '../../packages/web/src/i18n/negotiate.ts';
import { landed, signIn } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The Commons post page on the lane database: its view header, a feed row's age in the meta line and the exact
// date and time in the rail (or the info button's panel), Share and its menu, the spoiler badge, and the gate standing in for a sensitive post. The thread under it
// is e2e/comments' (thread.spec.ts); the page's reading, voting and the author's actions are post.spec.ts's.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });

type Seed = {
  password: string;
  secret: string;
  community: { handle: string };
  author: { name: string };
  posts: { plain: string; deletable: string; sensitive: string };
};

let seed: Seed;
test.beforeAll(() => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-b1.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  seed = JSON.parse(out) as Seed;
});

const url = (id: string) => `/post/${id}`;
const header = (handle: string) => ({ name: `Post in !${handle}` });

test('the view header names the community, the meta line gives the age as a feed row does, and the rail the exact date and time', async ({
  page,
}) => {
  // Wide enough for the rail beside the centre column and the open sidebar.
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoHydrated(page, url(seed.posts.plain));
  await expect(page.getByRole('link', header(seed.community.handle))).toHaveAttribute('href', `/c/${seed.community.handle}`);
  const age = page.locator('.post .pb-post__meta time');
  await expect(age.locator('span').first()).toHaveText(/^\d+\s[a-z]+\sago$/);
  const rail = page.getByRole('complementary', { name: 'About this post' });
  await expect(rail.getByRole('link', { name: new RegExp(`!${seed.community.handle}`) }).first()).toBeVisible();
  await expect(rail).toContainText('In this thread');
  // Whoever started it as the byline names them: their avatar and name in one link, level with its label.
  const author = rail.getByRole('link', { name: seed.author.name, exact: true });
  await expect(author).toHaveAttribute('href', `/u/${seed.author.name}`);
  const [label, avatar] = await Promise.all(
    [rail.getByText('Started by'), author.locator('.muxui-avatar')].map(async (part) => (await part.boundingBox())!),
  );
  expect(avatar!.height).toBe(24);
  expect(Math.abs(avatar!.y - label!.y)).toBeLessThanOrEqual(1);
  // The first of the rail's times is the post's own, the meta line's title; the thread's last activity follows it.
  const posted = rail.locator('time').first();
  await expect(posted).toHaveText(/^[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{2}:\d{2} [AP]M UTC$/);
  await expect(age).toHaveAttribute('title', (await posted.textContent())!);
});

test('where the rail gives way, the info button beside the bell opens the rail’s sections', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await gotoHydrated(page, url(seed.posts.plain));
  await expect(page.getByRole('complementary', { name: 'About this post' })).toBeHidden();
  await page.getByRole('button', { name: 'About this post', exact: true }).click();
  const facts = page.getByRole('dialog', { name: 'About this post', exact: true });
  await expect(facts.getByRole('heading', { name: 'In this thread' })).toBeVisible();
  for (const label of ['Started by', 'Posted', 'Last activity']) await expect(facts).toContainText(label);
  await expect(facts.locator('time').first()).toHaveText(/ UTC$/);
});

test('the header’s actions run the bell, the info button, then More, last at every width, in focus order too', async ({ page }) => {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${seed.author.name}`, seed.password);
  await landed(page, '/');
  for (const width of [1000, 600]) {
    await page.setViewportSize({ width, height: 800 });
    await gotoHydrated(page, url(seed.posts.plain));
    const names = await page
      .getByRole('navigation', { name: 'Page' })
      .locator('.pb-vh__trailing button:visible')
      .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));
    // On a phone the drawer's button follows the page's own actions.
    expect(names.filter((name) => name !== 'Open navigation')).toEqual([
      'Follow thread',
      'About this post',
      expect.stringMatching(/^More actions for /),
    ]);
  }
});

// At 320px the info button gives way (shell.css), so the bar holds the bell, then More, then the drawer's button.
for (const locale of SUPPORTED_LOCALES) {
  test(`at 320px in ${locale} the header fits with and without Back, More after the bell`, async ({ browser, baseURL, page: english }) => {
    await gotoHydrated(english, '/auth/sign-in');
    await signIn(english, `@${seed.author.name}`, seed.password);
    await landed(english, '/');
    const context = await browser.newContext({
      baseURL,
      storageState: await english.context().storageState(),
      locale,
      extraHTTPHeaders: { 'Accept-Language': locale },
      viewport: { width: 320, height: 640 },
    });
    const page = await context.newPage();
    const bar = page.locator('nav.pb-frame-vh');
    const fits = async (back: boolean) => {
      await expect(bar.locator('.post-menu button')).toBeEnabled();
      await expect(bar.locator('.pb-vh__leading').getByRole('button', { name: 'Back' })).toHaveCount(back ? 1 : 0);
      const trailing = await bar
        .locator('.pb-vh__trailing button:visible')
        .evaluateAll((buttons) =>
          buttons.map((button) =>
            button.closest('.post-menu') ? 'more' : button.getAttribute('aria-pressed') === null ? 'other' : 'bell',
          ),
        );
      expect(trailing).toEqual(['bell', 'more', 'other']);
      const more = await bar.locator('.post-menu button').boundingBox();
      expect(more!.x + more!.width).toBeLessThanOrEqual(320);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    };
    await gotoHydrated(page, url(seed.posts.plain));
    await fits(false);
    // Back stands in for the mark once the tab has a page of this site before this one.
    await gotoHydrated(page, `/c/${seed.community.handle}?sort=new`);
    await page.locator(`a[href$="/post/${seed.posts.plain}"]`).first().click();
    await landed(page, `**/post/${seed.posts.plain}`);
    await fits(true);
    await context.close();
  });
}

test.describe('Share', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
  const status = '.post-share__status';
  const share = (page: Page) => page.getByRole('button', { name: 'Share', exact: true });

  test('its menu’s Copy post link puts the post’s address on the clipboard, says so in a toast and gives focus back', async ({
    page,
    baseURL,
  }) => {
    await gotoHydrated(page, url(seed.posts.plain));
    await expect(page.getByRole('button', { name: 'Copy link' })).toHaveCount(0);
    await share(page).click();
    await page
      .getByRole('menu', { name: /^Share ./ })
      .getByRole('menuitem', { name: 'Copy post link' })
      .click();
    await expect(share(page)).toBeFocused();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(new URL(url(seed.posts.plain), baseURL).href);
    await expect(page.locator('.muxui-toast[data-muxui-variant="success"]', { hasText: 'Link copied' })).toBeVisible();
    await expect(page.locator(status)).toHaveText('');
  });

  test('Share via… gives the share sheet the address and the title, and says nothing after', async ({ page, baseURL }) => {
    await page.addInitScript(() => {
      const shared: unknown[] = [];
      Object.assign(window, { shared });
      Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async (data: unknown) => void shared.push(data) });
    });
    await gotoHydrated(page, url(seed.posts.plain));
    const title = await page.locator('#post-title').textContent();
    await share(page).click();
    await page.getByRole('menuitem', { name: 'Share via…' }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared))
      .toEqual([{ url: new URL(url(seed.posts.plain), baseURL).href, title }]);
    await expect(page.locator(status)).toHaveText('');
    await expect(page.locator('.muxui-toast')).toHaveCount(0);
    await expect(share(page)).toBeFocused();
  });

  test('without a share sheet the menu has Copy post link alone, and a refused clipboard shows the link to copy by hand', async ({
    page,
    baseURL,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: undefined });
      Object.defineProperty(navigator.clipboard, 'writeText', { value: () => Promise.reject(new Error('refused')) });
    });
    await gotoHydrated(page, url(seed.posts.plain));
    await share(page).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Copy post link']);
    await page.getByRole('menuitem').click();
    await expect(page.locator(status)).toHaveText(`Copy this link: ${new URL(url(seed.posts.plain), baseURL).href}`);
    await expect(page.locator('.muxui-toast')).toHaveCount(0);
  });
});

test('a post whose text holds a spoiler says so beside its title', async ({ page }) => {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${seed.author.name}`, seed.password);
  await landed(page, '/');
  await gotoHydrated(page, url(seed.posts.deletable));
  await expect(page.locator('.post-flags')).toHaveCount(0);
  const saved = await page.evaluate(
    async (id) =>
      (
        await fetch(`/submit?edit=${id}`, {
          method: 'POST',
          headers: { accept: 'application/json' },
          body: new URLSearchParams({
            type: 'text',
            title: 'A post with an ending',
            body: 'Read on.\n\n::: spoiler The ending\nIt was a dream.\n:::',
          }),
        })
      ).status,
    seed.posts.deletable,
  );
  expect(saved).toBe(200);
  await gotoHydrated(page, url(seed.posts.deletable));
  await expect(page.locator('.post-flags')).toHaveText('Spoiler');
  await expect(page.locator('.post-text details')).toHaveCount(1);
});

test('the gate stands in for a sensitive post: no thread, no reply and no Share, under the view header', async ({ page }) => {
  await gotoHydrated(page, url(seed.posts.sensitive));
  await expect(page.getByText('This post is NSFW')).toBeVisible();
  await expect(page.getByRole('link', header(seed.community.handle))).toBeVisible();
  await expect(page.locator('#comments')).toHaveCount(0);
  await expect(page.getByRole('form', { name: 'Reply' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(seed.secret);
});
