import { expect, test, type Browser, type Page } from '@playwright/test';
import { localInstance } from '../../packages/core/src/db/local-instance.ts';
import { closePools } from '../../packages/core/src/db/pools.ts';
import { db } from '../../packages/core/src/db/read.ts';
import { writer } from '../../packages/core/src/db/write.ts';
import { findCommunityId } from '../../packages/core/src/communities/read.ts';
import { seedFeedPost } from '../../packages/core/src/testing/seed-c1.ts';
import { actorDocument, nodeInfoRoutes, rsaKeys, stubFetch, webfingerAnswer } from '../../packages/core/src/testing/seed-fed-a.ts';
import { clearHome, resetHomeShows, seedHomeShows, seedOnHome, seedSiteAccount } from '../../packages/core/src/testing/seed-home.ts';
import { seedActor, seedInstance } from '../../packages/core/src/testing/seed.ts';
import { addDue } from '../../packages/federation/src/home/run.ts';
import { expectAccessible, expectAccessibleOnPhone } from '../auth/support.ts';
import { seedWorld, signedInAdmin, type World } from '../modlog/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The admins' Communities tab, and Home after each of its steps: switched to the communities admins choose, two added
// by address (the worker's run is made here, against stubbed servers), one taken off, one removed and restored; then
// the same by plain forms. `home.shows` and the site's own account are the whole site's, so this spec is serial.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database to choose communities (DATABASE_URL)');
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const suffix = Math.random().toString(36).slice(2, 8);
const tab = '/admin/communities';
const host = `tab-${suffix}.example`;
const { publicKeyPem } = rsaKeys();
/** The other server: it has these communities and no others. */
const { fetch } = stubFetch({
  ...nodeInfoRoutes(host, 'lemmy', '0.19.21'),
  ...Object.fromEntries(
    ['tides', 'bread', 'moss'].flatMap((name) => {
      const body = { ...actorDocument(host, name, { kind: 'Group', publicKeyPem }), name: `${name} ${suffix}` };
      const finger = webfingerAnswer(`acct:${name}@${host}`, [{ href: body.id, type: 'Group' }]);
      return [
        [body.id, { body }],
        [
          `https://${host}/.well-known/webfinger?resource=${encodeURIComponent(`acct:${name}@${host}`)}`,
          { type: 'application/jrd+json', body: finger },
        ],
      ];
    }),
  ),
});
const work = () => addDue({ fetch, gapMs: 0 });

let world: World;
let state: Awaited<ReturnType<ReturnType<Page['context']>['storageState']>>;
/** Each community's post, by the community's name. */
const posts: Record<string, string> = {};
let far: Awaited<ReturnType<typeof seedInstance>>;
let author: { id: string };

/** As before the first add: no account of the site's, and no list, one a stopped run left half done included. */
const forgetAccount = async () => {
  await writer().execute('delete from site_account');
  await writer().execute('delete from home_adds');
};

async function postIn(name: string, community: { id: string; apId?: string }, instance = far) {
  posts[name] = (await seedFeedPost(instance, community as never, author as never, { title: `${name} ${suffix}` })).id;
}

test.beforeAll(async ({ browser }) => {
  world = seedWorld();
  await resetHomeShows();
  await clearHome();
  await forgetAccount();
  const here = await localInstance(db());
  const local = { id: here.id, domain: new URL(here.origin).host, local: true };
  far = await seedInstance(`other-${suffix}.example`, false);
  author = await seedActor(far, 'Person', `author_${suffix}`);
  await postIn('here', await seedActor(local, 'Group', `here_${suffix}`), local as never);
  await postIn('other', await seedActor(far, 'Group', 'other', { displayName: `other ${suffix}` }));
  const page = await (await browser.newContext()).newPage();
  await signedInAdmin(page, world);
  state = await page.context().storageState();
  await page.context().close();
});
test.afterAll(async () => {
  await resetHomeShows();
  await clearHome();
  await forgetAccount();
  await closePools();
});

/** Which of the seeded posts Home shows. */
async function home(page: Page): Promise<string[]> {
  const html = await (await page.request.get('/?sort=new')).text();
  return Object.keys(posts)
    .filter((name) => html.includes(`data-post="${posts[name]}"`))
    .sort();
}
const row = (page: Page, name: string) => page.getByRole('listitem', { name: `${name} ${suffix}` });
const adminPage = async (browser: Browser, options: Parameters<Browser['newContext']>[0] = {}) =>
  (await browser.newContext({ storageState: state, locale: 'en-US', ...options })).newPage();

test('an admin chooses what Home shows, adds two communities, takes one off, and removes and restores the other', async ({ browser }) => {
  const page = await adminPage(browser);
  await gotoHydrated(page, tab);
  await expect(page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Communities' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(await home(page)).toEqual(['here', 'other']);

  await page.getByText('Communities you choose', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('When a member joins another community, it stays off Home until an admin puts it there.');
  await dialog.getByRole('button', { name: /^Take \d+ off Home$/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('radio', { name: 'Communities you choose' })).toBeChecked();
  await expect(page.getByText(/^Nothing chosen yet\. Home shows only the \d+ communit/)).toBeVisible();
  expect(await home(page)).toEqual(['here']);

  await page.getByRole('link', { name: 'Add communities' }).click();
  const add = dialog.getByRole('button', { name: 'Add', exact: true });
  const addresses = dialog.getByRole('textbox', { name: 'Addresses' });
  await addresses.fill('My favourites:');
  await add.click();
  await expect(addresses).toHaveAccessibleDescription(/Enter at least one address\./);
  await expect(addresses).toBeFocused();
  await addresses.fill(`- tides@${host} (Tides): 12\n!bread@${host}\nnothing@${host}`);
  await dialog.getByRole('textbox', { name: 'Name of the account that joins for this site' }).fill(`site_${suffix}`);
  await add.click();
  await expect(dialog.getByText('0 of 3 looked up')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  // Closed, the page keeps count; an admin who comes back to the tab finds the list again.
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toBeHidden();
  await gotoHydrated(page, '/admin/bans');
  await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name: 'Communities' }).click();
  await expect(page.getByText('0 of 3 looked up')).toBeVisible();
  // The form is free for another list meanwhile.
  await page.getByRole('link', { name: 'Add communities' }).click();
  await expect(addresses).toHaveValue('');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(await work()).toBe(3);
  await expect(page.getByText('3 of 3 looked up')).toBeVisible();
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(dialog.getByRole('listitem').first()).toContainText('Not found');
  await expect(dialog.getByRole('listitem').filter({ hasText: `tides@${host}` })).toContainText('Waiting for its server');
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(tab);

  for (const name of ['tides', 'bread']) await postIn(name, { id: (await findCommunityId(`${name}@${host}`))! });
  expect(await home(page)).toEqual(['bread', 'here', 'tides']);

  await gotoHydrated(page, `${tab}?${new URLSearchParams({ q: host })}`);
  await expect(page.getByRole('navigation', { name: 'Communities shown' }).getByRole('link', { name: /^On Home/ })).toHaveText(/2$/);
  await row(page, 'bread')
    .getByRole('button', { name: /^Take off Home/ })
    .click();
  await expect(row(page, 'bread').getByRole('button', { name: /^Put on Home/ })).toBeFocused();
  expect(await home(page)).toEqual(['here', 'tides']);

  await row(page, 'tides')
    .getByRole('link', { name: `Remove tides ${suffix}` })
    .click();
  await dialog.getByLabel('Reason (optional)').fill('Mostly adverts.');
  await dialog.getByRole('button', { name: 'Remove from this site' }).click();
  const restore = row(page, 'tides').getByRole('button', { name: 'Restore' });
  await expect(restore).toBeFocused();
  await expect(row(page, 'tides')).toContainText(`by @${world.admin.name}`);
  await expect(row(page, 'tides')).toContainText('Mostly adverts.');
  expect(await home(page)).toEqual(['here']);
  await restore.click();
  // On Home as it was, and asked to join again.
  await expect(row(page, 'tides')).toContainText('Waiting for its server');
  await expect(row(page, 'tides').getByRole('button', { name: /^Take off Home/ })).toBeFocused();
  expect(await home(page)).toEqual(['here', 'tides']);

  await row(page, 'tides')
    .getByRole('button', { name: /^More actions/ })
    .click();
  await page.getByRole('menuitem', { name: 'Ask to join again' }).click();
  await expect(page.getByText(`Asked to join tides ${suffix} again.`).first()).toBeVisible();
  await page.context().close();
});

test('on a filter, communities put on Home hide none on the next page; one that cannot be read again is freed', async ({ browser }) => {
  await seedHomeShows('chosen');
  const crowd = await seedInstance(`crowd-${suffix}.example`, false);
  const names = Array.from({ length: 27 }, (_, n) => `n${String(n).padStart(2, '0')}`);
  for (const name of names) await seedActor(crowd, 'Group', name, { displayName: `${name} ${suffix}` });
  const page = await adminPage(browser);
  const off = `${tab}?show=off&q=${crowd.domain}`;
  await gotoHydrated(page, off);
  const shown = async () =>
    (
      await page
        .getByRole('list', { name: 'Communities' })
        .getByRole('link', { name: new RegExp(`^n\\d\\d ${suffix}$`) })
        .allTextContents()
    ).map((text) => text.slice(0, 3));
  const put = (name: string) => row(page, name).getByRole('button', { name: /^Put on Home/ });
  const taken = (name: string) => row(page, name).getByRole('button', { name: /^Take off Home/ });
  const first = names.slice(0, 20);
  expect(await shown()).toEqual(first);
  for (const name of ['n00', 'n05', 'n19']) {
    await put(name).click();
    await expect(taken(name)).toBeFocused();
  }
  expect(await shown()).toEqual(first);
  await page.getByRole('link', { name: 'Next' }).click();
  await expect(row(page, 'n20')).toBeVisible();
  expect(await shown()).toEqual(names.slice(20));

  // Back on the filter it is drawn afresh.
  await page.getByRole('link', { name: 'First page' }).click();
  await expect(row(page, 'n01')).toBeVisible();
  expect(await shown()).toEqual(names.filter((name) => !['n00', 'n05', 'n19'].includes(name)).slice(0, 20));

  // The reading of the changed row fails once.
  let failed = false;
  await page.route(/_serverFn/, (route) => {
    if (failed) return route.continue();
    failed = true;
    return route.abort();
  });
  await put('n01').click();
  await expect(row(page, 'n01')).toHaveCount(0);
  expect(failed).toBe(true);
  await expect(put('n02')).toBeEnabled();

  // On Home with no join of the site's, as an import would leave it.
  await seedOnHome({ id: (await findCommunityId(`n03@${crowd.domain}`))! });
  await gotoHydrated(page, `${tab}?show=home&q=${crowd.domain}`);
  await expect(row(page, 'n03')).toContainText('Not joined');
  await row(page, 'n03')
    .getByRole('button', { name: /^More actions/ })
    .click();
  await page.getByRole('menuitem', { name: 'Ask to join again' }).click();
  await expect(row(page, 'n03')).toContainText('Waiting for its server');
  await expect(row(page, 'n03')).not.toContainText('Not joined');
  // A search that reads as a value is a search.
  await gotoHydrated(page, `${tab}?q=true`);
  await expect(page.getByRole('searchbox', { name: 'Search communities' })).toHaveValue('true');
  await page.context().close();
});

for (const width of [1280, 390])
  test(`the tab has no accessibility problem and nothing past its edge at ${width}`, async ({ browser }) => {
    const page = await adminPage(browser, { viewport: { width, height: 900 } });
    await gotoHydrated(page, tab);
    await expect(page.getByRole('heading', { name: 'Home shows' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // The four filters are one line, a phone's too.
    const filters = page.getByRole('navigation', { name: 'Communities shown' }).getByRole('link');
    await expect(filters).toHaveCount(4);
    const tops = await filters.evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    await (width < 600 ? expectAccessibleOnPhone : expectAccessible)(page);
    await page.context().close();
  });

test('without scripts the same is done by plain forms, and a reload says how a list goes', async ({ browser }) => {
  await seedHomeShows('everything');
  await clearHome();
  await forgetAccount();
  await seedSiteAccount(
    (await writer().execute<{ id: string }>(`select id from actors where name = '${world.admin.name}'`))[0]!.id,
    `again_${suffix}`,
  );
  await seedOnHome({ id: (await findCommunityId(`bread@${host}`))! });
  const page = await adminPage(browser, { javaScriptEnabled: false });
  await page.goto(tab);
  await page.getByText('Communities you choose', { exact: true }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('radio', { name: 'Communities you choose' })).toBeChecked();
  expect(await home(page)).toEqual(['bread', 'here']);

  await page.getByRole('searchbox', { name: 'Search communities' }).fill(host);
  await page.getByRole('searchbox', { name: 'Search communities' }).press('Enter');
  await page
    .getByRole('navigation', { name: 'Communities shown' })
    .getByRole('link', { name: /^On Home/ })
    .click();
  await expect(page).toHaveURL(`${tab}?show=home&q=${host}`);
  await row(page, 'bread')
    .getByRole('button', { name: /^Take off Home/ })
    .click();
  await expect(page.getByText('No communities match.')).toBeVisible();
  expect(await home(page)).toEqual(['here']);

  await page.getByRole('navigation', { name: 'Communities shown' }).getByRole('link', { name: /^All/ }).click();
  await row(page, 'bread')
    .getByRole('button', { name: /^Put on Home/ })
    .click();
  await row(page, 'bread').getByRole('button', { name: 'Ask to join again' }).click();
  await expect(row(page, 'bread')).toContainText('Waiting for its server');
  await row(page, 'bread')
    .getByRole('link', { name: `Remove bread ${suffix}` })
    .click();
  await row(page, 'bread').getByLabel('Reason (optional)').fill('Stale.');
  await row(page, 'bread').getByRole('button', { name: 'Remove from this site' }).click();
  await page
    .getByRole('navigation', { name: 'Communities shown' })
    .getByRole('link', { name: /^Removed/ })
    .click();
  await expect(row(page, 'bread')).toContainText('Stale.');
  expect(await home(page)).toEqual(['here']);
  await row(page, 'bread').getByRole('button', { name: 'Restore' }).click();
  expect(await home(page)).toEqual(['bread', 'here']);

  await page.getByRole('link', { name: 'Add communities' }).click();
  await page.getByRole('textbox', { name: 'Addresses' }).fill(`moss@${host}`);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  // One of the two is the notice scripts would use, not drawn here.
  await expect(page.getByText('0 of 1 looked up').filter({ visible: true })).toBeVisible();
  // Back on the tab by its own address, the list is there too, and leads to its outcome.
  await page.goto(tab);
  const reload = page.getByRole('link', { name: 'Reload' });
  await expect(reload).toHaveAttribute('href', /\?job=/);
  await work();
  await reload.click();
  await expect(page.getByText('1 of 1 looked up').filter({ visible: true })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page).toHaveURL(tab);
  await expect(page.getByText('1 of 1 looked up')).toHaveCount(0);
  await page.goto(`${tab}?q=moss@${host}`);
  await expect(row(page, 'moss')).toContainText('On Home');
  await page.context().close();
});
