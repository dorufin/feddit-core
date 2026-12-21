import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// A row's Join (row-join.tsx), at the top right before the row's menu, on lists of posts from many communities: Join,
// its busy second, Joined for a local community and Pending for a remote one, a refusal's toast, every row of the
// community and its hover card changing together, and where there is no Join (signed out, a joined or banned
// community, the community's own page, Subscribed). Each test has a viewer of its own, whose Saved page holds the
// seed's six posts in a fixed order (seed-feed-join.ts).
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');

type Seed = {
  password: string;
  viewers: string[];
  author: string;
  communities: { kiln: string; garden: string; joined: string; banned: string; remote: string };
  titles: { kiln: string; kilnSecond: string; remote: string; garden: string; joined: string; banned: string };
};

let seed: Seed;
test.beforeAll(() => {
  const out = execFileSync('node', ['packages/core/src/testing/seed-feed-join.ts', 'e2e'], {
    cwd: join(import.meta.dirname, '../..'),
    encoding: 'utf8',
  });
  seed = JSON.parse(out) as Seed;
});

async function signedIn(page: Page, viewer: number) {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${seed.viewers[viewer]}`, seed.password);
  await landed(page, '/');
}

const row = (page: Page, title: string) => page.locator('article').filter({ has: page.getByRole('heading', { name: title }) });
const joinIn = (scope: Locator) => scope.locator('.pb-post__join');

test('Join on a local community: busy for a second, then Joined on every row of it; after a reload, no Join', async ({ page }) => {
  await signedIn(page, 0);
  await gotoHydrated(page, '/saved');
  const first = row(page, seed.titles.kiln);
  const second = row(page, seed.titles.kilnSecond);
  // Join sits in the corner, on the meta line, before the row's last control; no Join on a joined or banned community.
  await expect(first.getByRole('button', { name: 'Join', exact: true })).toHaveAttribute('data-muxui-variant', 'primary');
  await expect(joinIn(row(page, seed.titles.joined))).toHaveCount(0);
  await expect(joinIn(row(page, seed.titles.banned))).toHaveCount(0);
  const meta = (await first.locator('.pb-post__meta').boundingBox())!;
  const button = (await first.getByRole('button', { name: 'Join', exact: true }).boundingBox())!;
  expect(button.y).toBeLessThan(meta.y + meta.height);
  expect(button.x).toBeGreaterThan(meta.x);

  const started = Date.now();
  await first.getByRole('button', { name: 'Join', exact: true }).click();
  // Both rows of the community are busy together.
  await expect(joinIn(first)).toHaveAttribute('aria-busy', 'true');
  await expect(joinIn(second)).toHaveAttribute('aria-busy', 'true');
  const joined = 'Joined, Leave this community';
  await expect(first.getByRole('button', { name: joined })).toBeVisible();
  expect(Date.now() - started).toBeGreaterThanOrEqual(1000);
  await expect(second.getByRole('button', { name: joined })).toBeVisible();
  await expect(joinIn(first)).not.toHaveAttribute('aria-busy');

  // The next load: a joined community's rows have no Join.
  await page.reload();
  await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
  await expect(row(page, seed.titles.kiln)).toBeVisible();
  await expect(joinIn(row(page, seed.titles.kiln))).toHaveCount(0);
  await expect(joinIn(row(page, seed.titles.kilnSecond))).toHaveCount(0);
  await expect(joinIn(row(page, seed.titles.garden))).toHaveCount(1);
});

test('Join on a remote community: Pending, still Pending after a reload, and a press cancels the request', async ({ page }) => {
  await signedIn(page, 1);
  await gotoHydrated(page, '/saved');
  const remote = row(page, seed.titles.remote);
  await remote.getByRole('button', { name: 'Join', exact: true }).click();
  const pending = remote.getByRole('button', { name: 'Pending, Cancel the request' });
  await expect(pending).toBeVisible();
  await page.reload();
  await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
  await expect(pending).toBeVisible();
  await pending.click();
  await expect(remote.getByRole('button', { name: 'Join', exact: true })).toBeVisible();
  await page.reload();
  await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
  await expect(remote.getByRole('button', { name: 'Join', exact: true })).toBeVisible();
});

test('a refused Join says why in a danger toast, with the community page’s words, and stays Join', async ({ page }) => {
  await signedIn(page, 2);
  await gotoHydrated(page, '/saved');
  const garden = `/c/${seed.communities.garden}`;
  await page.route(
    (url) => url.pathname === garden,
    (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'community.banned' }) })
        : route.fallback(),
  );
  const gardenRow = row(page, seed.titles.garden);
  await gardenRow.getByRole('button', { name: 'Join', exact: true }).click();
  const toast = page.locator('.muxui-toast');
  await expect(toast).toContainText('You are banned from this community.');
  await expect(toast).toHaveAttribute('data-muxui-variant', 'danger');
  await expect(gardenRow.getByRole('button', { name: 'Join', exact: true })).toBeVisible();
  await expect(joinIn(gardenRow)).not.toHaveAttribute('aria-busy');
});

/** The feed at `path` with the row titled `title` drawn: the list loads more as it is scrolled, as a reader would. */
async function scrollTo(page: Page, path: string, title: string) {
  await gotoHydrated(page, path);
  await expect(async () => {
    if ((await row(page, title).count()) === 0) await page.locator('.feed-list > li').last().scrollIntoViewIfNeeded();
    await expect(row(page, title)).toHaveCount(1, { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
}

test('a row’s Join and the community’s hover card agree, whichever is pressed', async ({ page }) => {
  await signedIn(page, 3);
  // A feed's rows have hover cards (Saved's have none): Local, newest first.
  await scrollTo(page, '/local?sort=new', seed.titles.kilnSecond);
  const first = row(page, seed.titles.kiln);
  await first.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(first.getByRole('button', { name: 'Joined, Leave this community' })).toBeVisible();
  // The card on the row's community name says Joined too, and leaving there brings Join back on both rows.
  const name = first.locator('.pb-post__community');
  // The card's code loads after hydration; the name says it has a card once it can open.
  await expect(name).toHaveAttribute('aria-haspopup', 'dialog');
  await name.scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
  const box = (await name.boundingBox())!;
  await page.mouse.move(box.x - 4, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  const card = page.getByRole('dialog', { name: `About !${seed.communities.kiln}` });
  await expect(card.getByRole('button', { name: 'Joined, Leave this community' })).toBeVisible();
  await expect.poll(() => card.evaluate((element) => element.getAnimations().length)).toBe(0);
  await card.getByRole('button', { name: 'Joined, Leave this community' }).click();
  await expect(card.getByRole('button', { name: 'Join', exact: true })).toBeVisible();
  await expect(first.getByRole('button', { name: 'Join', exact: true })).toBeVisible();
  await expect(row(page, seed.titles.kilnSecond).getByRole('button', { name: 'Join', exact: true })).toBeVisible();
});

test('Join is on Home and a profile’s posts; not on the community’s own page, not on Subscribed', async ({ page }) => {
  await signedIn(page, 4);
  await gotoHydrated(page, '/?sort=new');
  await expect(page.locator('.feed-list .pb-post__join').first()).toBeVisible();
  await gotoHydrated(page, `/u/${seed.author}`);
  await expect(joinIn(row(page, seed.titles.kiln))).toHaveCount(1);
  await expect(joinIn(row(page, seed.titles.joined))).toHaveCount(0);
  await gotoHydrated(page, `/c/${seed.communities.kiln}`);
  await expect(row(page, seed.titles.kiln)).toBeVisible();
  await expect(page.locator('article .pb-post__join')).toHaveCount(0);
  await gotoHydrated(page, '/subscribed?sort=new');
  await expect(row(page, seed.titles.joined)).toBeVisible();
  await expect(page.locator('.feed-list .pb-post__join')).toHaveCount(0);
});

test('signed out there is no Join at all', async ({ page }) => {
  for (const path of ['/?sort=new', '/local?sort=new', `/u/${seed.author}`]) {
    await gotoHydrated(page, path);
    await expect(page.locator('article').first()).toBeVisible();
    await expect(page.locator('.pb-post__join'), path).toHaveCount(0);
  }
});
