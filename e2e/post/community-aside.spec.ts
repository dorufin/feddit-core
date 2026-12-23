import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, landed, signIn } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The community first in a post's aside (post/-ui/post-rail.tsx): what it says, Join from there, where the aside gives
// way, and what a viewer who blocks it or is banned from it gets. What core holds back is communities/aside.test.ts's.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.use({ viewport: { width: 1440, height: 900 } });

type Community = { id: string; handle: string };
type Seed = {
  password: string;
  suffix: string;
  people: { moderator: string; member: string; banned: string; declared: string };
  communities: { open: Community; remote: Community & { host: string } };
  posts: { plain: string; remote: string; quiet: string; quietComment: string };
};
let seed: Seed;
test.beforeAll(() => {
  seed = JSON.parse(
    execFileSync('node', ['packages/core/src/testing/seed-comm.ts', 'e2e'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8' }),
  ) as Seed;
});

const aside = (page: Page) => page.getByRole('complementary', { name: 'About this post' });
const info = (page: Page) => page.getByRole('dialog', { name: 'About this post', exact: true });
/** The value of one of the community's numbers. */
const stat = (scope: ReturnType<typeof aside>, label: string) =>
  scope
    .locator('.pb-facts--stats .pb-facts__item')
    .filter({ has: scope.page().locator('dt', { hasText: new RegExp(`^${label}$`) }) })
    .locator('dd');

async function signedIn(page: Page, name: string) {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${name}`, seed.password);
  await landed(page, '/');
}

test('the aside starts with the community: its name over its address with Join beside both, its text and numbers', async ({ page }) => {
  await gotoHydrated(page, `/post/${seed.posts.remote}`);
  await expect(aside(page).getByRole('heading')).toHaveText(['Lab', 'In this thread', 'Moderators']);
  const lab = aside(page).getByRole('region', { name: 'Lab' });
  await expect(lab).toContainText('The remote lab.');
  await expect(lab.locator('dt')).toHaveText(['Subscribers here']);
  const open = lab.getByRole('link', { name: `Open on ${seed.communities.remote.host}` });
  await expect(open).toHaveAttribute('data-muxui-variant', 'outline');
  const box = async (locator: ReturnType<typeof lab.locator>) => (await locator.boundingBox())!;
  const address = lab.locator('.post-community__handle');
  const [section, picture, name, join, handle, line] = await Promise.all([
    box(lab),
    box(lab.locator('.muxui-avatar')),
    box(lab.getByRole('heading')),
    box(lab.getByRole('button', { name: 'Join' })),
    box(address),
    address.evaluate((element) => parseFloat(getComputedStyle(element).lineHeight)),
  ]);
  // The address straight under the name, and the picture and Join on the centre of the name and the address's first line:
  // the seed's random host can be wide enough to take a second one.
  expect(handle.y).toBeCloseTo(name.y + name.height, 0);
  const centre = (name.y + handle.y + line) / 2;
  for (const part of [picture, join]) expect(Math.abs(part.y + part.height / 2 - centre)).toBeLessThanOrEqual(1);
  expect(join.x + join.width).toBeCloseTo(section.x + section.width - 16, 0);
  expect(name.x).toBeGreaterThan(picture.x + picture.width);
  const link = await box(lab.getByRole('link').first());
  expect(link.x + link.width).toBeLessThanOrEqual(join.x);
  expect(handle.x).toBe(name.x);
  // The picture, the name and the handle are one link to the community.
  await expect(lab.getByRole('link').first()).toHaveAttribute('href', `/c/${seed.communities.remote.handle}`);

  await gotoHydrated(page, `/post/${seed.posts.plain}`);
  await expect(aside(page).getByRole('heading')).toHaveText([`Open ${seed.suffix}`, 'In this thread', 'Rules', 'Moderators']);
  await expect(aside(page).getByRole('region', { name: 'Rules' })).toContainText('Be civil');
  await expectAccessible(page);
});

test('a post’s page and a comment’s own are noindex where their community asks search engines to stay out, and only there', async ({
  request,
}) => {
  const { plain, quiet, quietComment } = seed.posts;
  const noindex = 'name="robots" content="noindex"';
  expect(await (await request.get(`/post/${plain}`)).text()).not.toContain('name="robots"');
  for (const path of [`/post/${quiet}`, `/post/${quiet}/comments/${quietComment}`]) {
    const answer = await request.get(path);
    expect([answer.status(), (await answer.text()).includes(noindex)], path).toEqual([200, true]);
  }
});

test('Join from a post joins and stays there; a remote community’s waits as Pending; a refusal is said under the button', async ({
  page,
}) => {
  await signedIn(page, seed.people.member);
  const here = `/post/${seed.posts.plain}?sort=new`;
  await gotoHydrated(page, here);
  const before = Number(await stat(aside(page), 'Subscribers').textContent());
  await aside(page).getByRole('button', { name: 'Join' }).click();
  await expect(aside(page).getByRole('button', { name: 'Joined, Leave this community' })).toBeVisible();
  await expect(stat(aside(page), 'Subscribers')).toHaveText(String(before + 1));
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(here);
  await aside(page).getByRole('button', { name: 'Joined, Leave this community' }).click();
  await expect(aside(page).getByRole('button', { name: 'Join', exact: true })).toBeVisible();
  await expect(stat(aside(page), 'Subscribers')).toHaveText(String(before));

  await page.route(`**/c/${seed.communities.open.handle}`, (route) => route.fulfill({ status: 400, json: { error: 'community.banned' } }));
  await aside(page).getByRole('button', { name: 'Join', exact: true }).click();
  const refusal = aside(page).getByRole('alert');
  await expect(refusal).toHaveText('You are banned from this community.');
  const lines = await Promise.all([refusal, aside(page).locator('.post-community__handle')].map((part) => part.boundingBox()));
  expect(lines[0]!.y).toBeGreaterThanOrEqual(lines[1]!.y + lines[1]!.height);

  await gotoHydrated(page, `/post/${seed.posts.remote}`);
  await aside(page).getByRole('button', { name: 'Join' }).click();
  await expect(aside(page).getByRole('button', { name: 'Pending, Cancel the request' })).toBeVisible();
});

test('without scripts Join comes back to the post, for a visitor by way of signing in; a refusal is said on the page', async ({
  page,
  browser,
}) => {
  await signedIn(page, seed.people.declared);
  const here = `/post/${seed.posts.plain}?sort=new`;
  const options = { javaScriptEnabled: false, viewport: { width: 1440, height: 900 } };
  const plain = await (await browser.newContext({ ...options, storageState: await page.context().storageState() })).newPage();
  await plain.goto(new URL(here, page.url()).href);
  await aside(plain).getByRole('button', { name: 'Join' }).click();
  await expect(aside(plain).getByRole('button', { name: 'Joined, Leave this community' })).toBeVisible();
  expect(new URL(plain.url()).pathname + new URL(plain.url()).search).toBe(here);
  await plain.goto(new URL(`${here}&error=auth.site_banned`, page.url()).href);
  await expect(plain.getByRole('alert')).toContainText('You are banned from');
  await plain.context().close();

  const visitor = await (await browser.newContext(options)).newPage();
  await visitor.goto(new URL(here, page.url()).href);
  await aside(visitor).getByRole('button', { name: 'Join' }).click();
  await visitor.waitForURL((url) => url.pathname === '/auth/sign-in' && url.searchParams.get('redirect') === here);
  await visitor.context().close();
});

test('where the aside gives way the info button has the same sections without Moderation, and Join works there', async ({ page }) => {
  await signedIn(page, seed.people.moderator);
  for (const width of [1000, 600]) {
    await page.setViewportSize({ width, height: 900 });
    await gotoHydrated(page, `/post/${seed.posts.plain}`);
    await page.getByRole('button', { name: 'About this post', exact: true }).click();
    // A sheet has a title of its own over the sections.
    await expect(info(page).getByRole('region')).toHaveCount(4);
    await expect(info(page).getByRole('region').getByRole('heading')).toHaveText([
      `Open ${seed.suffix}`,
      'In this thread',
      'Rules',
      'Moderators',
    ]);
    await expectAccessible(page);
    const [press, then] = width === 1000 ? ['Join', 'Joined, Leave this community'] : ['Joined, Leave this community', 'Join'];
    await info(page).getByRole('button', { name: press, exact: true }).click();
    await expect(info(page).getByRole('button', { name: then, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test('a viewer banned from the community has no Join; one who blocks it gets its name and handle alone', async ({ page, browser }) => {
  await signedIn(page, seed.people.banned);
  await gotoHydrated(page, `/post/${seed.posts.plain}`);
  const open = aside(page).getByRole('region', { name: `Open ${seed.suffix}` });
  await expect(open).toContainText('A friendly place');
  await expect(open.getByRole('button')).toHaveCount(0);

  const blocker = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await signedIn(blocker, seed.people.declared);
  const blocked = await blocker.evaluate(
    async (target) =>
      (
        await fetch('/settings/blocks', {
          method: 'POST',
          body: new URLSearchParams({ intent: 'add', kind: 'community', target }),
          headers: { accept: 'application/json' },
        })
      ).ok,
    seed.communities.remote.id,
  );
  expect(blocked).toBe(true);
  const response = await blocker.goto(`/post/${seed.posts.remote}`);
  expect(await response!.text()).not.toContain('The remote lab.');
  await expect(aside(blocker).getByRole('heading')).toHaveText(['Lab', 'In this thread']);
  await expect(aside(blocker).getByRole('region', { name: 'Lab' })).toHaveText(`Lab!${seed.communities.remote.handle}`);
  await blocker.context().close();
});
