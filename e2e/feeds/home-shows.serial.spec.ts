import { expect, test, type Page } from '@playwright/test';
import { localInstance } from '../../packages/core/src/db/local-instance.ts';
import { closePools } from '../../packages/core/src/db/pools.ts';
import { db } from '../../packages/core/src/db/read.ts';
import { writer } from '../../packages/core/src/db/write.ts';
import { seedFeedPost } from '../../packages/core/src/testing/seed-c1.ts';
import { clearHome, resetHomeShows, seedHomeShows, seedOnHome } from '../../packages/core/src/testing/seed-home.ts';
import { seedActor, seedInstance } from '../../packages/core/src/testing/seed.ts';
import { seedWorld, signedInAdmin } from '../modlog/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// Home in both settings of `home.shows`: everything this site receives, or this site's own communities and
// the remote ones admins chose. The setting changes every Home, and the last test hides every post Home would
// show, so this spec is serial; it puts both back.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database to choose communities (DATABASE_URL)');
test.describe.configure({ mode: 'serial', timeout: 60_000 });

const suffix = Math.random().toString(36).slice(2, 8);
const names = ['Local', 'Chosen', 'Other'] as const;
type Name = (typeof names)[number];
let rows: Record<Name, { handle: string; post: string }>;
let hidden: string[] = [];

test.beforeAll(async () => {
  const here = await localInstance(db());
  const local = { id: here.id, domain: new URL(here.origin).host, local: true };
  const far = await seedInstance(`home-${suffix}.example`, false);
  const author = await seedActor(far, 'Person', `author_${suffix}`);
  const seeded = await Promise.all(
    names.map(async (name) => {
      const instance = name === 'Local' ? local : far;
      const community = await seedActor(instance, 'Group', `${name.toLowerCase()}_${suffix}`);
      const post = await seedFeedPost(instance, community, author, { title: `${name} ${suffix}` });
      return [name, { community, handle: name === 'Local' ? community.name : `${community.name}@${far.domain}`, post: post.id }] as const;
    }),
  );
  rows = Object.fromEntries(seeded) as unknown as typeof rows;
  await seedOnHome(seeded.find(([name]) => name === 'Chosen')![1].community);
});
test.afterAll(async () => {
  await resetHomeShows();
  await clearHome();
  if (hidden.length > 0) await writer().execute(`update posts set removed_at = null where id = any('{${hidden.join(',')}}'::uuid[])`);
  await closePools();
});

/** Which of the three posts the list at `path` shows. */
async function shown(page: Page, path: string): Promise<Name[]> {
  await gotoHydrated(page, path);
  await expect(page.locator('.feed-list > li').first()).toBeVisible();
  const found = await Promise.all(
    names.map(async (name) => (await page.locator(`.feed-list > li[data-post="${rows[name].post}"]`).count()) > 0),
  );
  return names.filter((_, index) => found[index]);
}

test('a visitor’s Home shows every community, then only this site’s and the chosen ones; a community’s own page stays', async ({
  page,
}) => {
  await seedHomeShows('everything');
  expect(await shown(page, '/?sort=new')).toEqual(['Local', 'Chosen', 'Other']);
  await seedHomeShows('chosen');
  for (const path of ['/?sort=new', '/?sort=top&period=1h']) expect(await shown(page, path), path).toEqual(['Local', 'Chosen']);
  expect(await shown(page, `/c/${rows.Other.handle}`)).toEqual(['Other']);
  const atom = await (await page.request.get('/feed.atom')).text();
  expect(names.filter((name) => atom.includes(`${name} ${suffix}`))).toEqual(['Local', 'Chosen']);
});

test('with nothing chosen and nothing posted here, Home says so, and points an admin to the Communities tab', async ({ page, browser }) => {
  const world = seedWorld();
  const cleared = await writer().execute<{ id: string }>(`
    update posts set removed_at = now()
    where removed_at is null and deleted_at is null and community_id in (select id from actors where kind = 'Group' and local)
    returning id`);
  hidden = cleared.map(({ id }) => id);
  await clearHome();
  await seedHomeShows('chosen');
  const empty = page.locator('.pb-empty-state');
  for (const path of ['/', '/?sort=top&period=day']) {
    await gotoHydrated(page, path);
    await expect(empty.getByRole('heading', { name: 'Nothing on Home yet' })).toBeVisible();
    await expect(empty.getByRole('link', { name: 'Browse communities' })).toHaveAttribute('href', '/communities');
  }
  const admin = await (await browser.newContext()).newPage();
  await signedInAdmin(admin, world);
  await gotoHydrated(admin, '/');
  await expect(admin.locator('.pb-empty-state').getByRole('link', { name: 'Choose communities' })).toHaveAttribute(
    'href',
    '/admin/communities',
  );
  await admin.context().close();
});
