import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { contrast } from '../support/contrast.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { about, choose, community, openChooser, pill, seed, type Seed, signedIn, title } from './support.ts';

// Which community a post goes to: one pill that opens a searchable list, the person's own communities first, then the
// rest, then the directory; whole by keyboard; what is not there for this person is not there at all.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
// The community is beside the form from 1289px (side-state.ts WIDE_AT).
test.use({ viewport: { width: 1440, height: 900 } });

let world: Seed;
let poster: BrowserContext;
let moderator: BrowserContext;
let young: BrowserContext;
test.beforeAll(async ({ browser, baseURL }) => {
  world = seed();
  const { password, people } = world;
  [poster, moderator, young] = (await Promise.all(
    [people.poster, people.moderator, people.young].map((name) =>
      signedIn(browser, baseURL!, name, password).then(async (context) => {
        const state = await context.storageState();
        await context.close();
        return browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, storageState: state });
      }),
    ),
  )) as [BrowserContext, BrowserContext, BrowserContext];
});
test.afterAll(() => Promise.all([poster, moderator, young].map((context) => context.close())));

async function start(context: BrowserContext) {
  const page = await context.newPage();
  await gotoHydrated(page, '/submit');
  return page;
}
const group = (page: Page, name: string) => page.getByRole('listbox', { name: 'Communities' }).getByRole('group', { name });

test('the person’s communities come first, then the rest, then the directory; each row says what it is, and a closed one why', async () => {
  const page = await start(poster);
  const { open, remote, named, remoteStaff, staff, gone } = world.communities;
  await openChooser(page);
  await expect(group(page, 'Joined').getByRole('option', { name: 'Kettle Watchers', exact: true })).toHaveAccessibleDescription(
    `!${named.handle}`,
  );
  await expect(group(page, 'Joined').getByRole('option', { name: remote.handle.split('@')[0]!, exact: true })).toBeVisible();
  await expect(group(page, 'Not joined').getByRole('option', { name: open.handle, exact: true })).toHaveAccessibleDescription(
    `!${open.handle} \u00b7 0 members Local news that matters to the fediverse.`,
  );
  await expect(group(page, 'Directory').getByRole('option', { name: 'Browse all communities' })).toBeVisible();
  for (const { handle } of [remoteStaff, staff]) {
    await expect(community(page, handle)).toBeDisabled();
    await expect(community(page, handle)).toContainText('Mods only');
  }
  await expect(community(page, gone.handle)).toHaveCount(0);
  await page.close();
});

test('it is chosen by keyboard: typing finds by name or handle, Enter takes the first, Escape leaves it as it was', async () => {
  const page = await start(poster);
  const { open, named } = world.communities;
  await pill(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('searchbox', { name: 'Search communities' })).toBeFocused();
  await page.keyboard.type('kettle WATCH');
  await expect(page.getByRole('option')).toHaveCount(2);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(pill(page)).toHaveAccessibleName('Community: Kettle Watchers');
  await expect(pill(page)).toBeFocused();
  await expect(about(page)).toContainText(`!${named.handle}`);
  await page.keyboard.press('Enter');
  await page.keyboard.type(`!${open.handle}`);
  await expect(community(page, open.handle)).toBeVisible();
  // Escape empties the search, then closes the list.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('searchbox', { name: 'Search communities' })).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(pill(page)).toHaveAccessibleName('Community: Kettle Watchers');
  await page.close();
});

test('while the scripts are slow the pill is in its place, to be pressed once they have run, and the plain list never shows', async () => {
  const page = await poster.newPage();
  let release!: () => void;
  const later = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() === 'script') await later;
    await route.continue();
  });
  await page.goto('/submit', { waitUntil: 'commit' });
  await expect(pill(page)).toBeDisabled();
  await expect(page.getByRole('combobox', { name: 'Community' })).toHaveCount(0);
  // In its own font: the one before it is wider.
  await page.evaluate(() => document.fonts.ready);
  const before = await pill(page).boundingBox();
  release();
  await expect(pill(page)).toBeEnabled();
  expect(await pill(page).boundingBox()).toEqual(before);
  await page.close();
});

test('the chosen community and its whole description stand beside the form, and behind an info button where the rail gives way', async () => {
  const page = await start(poster);
  await expect(about(page)).toHaveText('Choose a community to see its description and rules.');
  await choose(page, world.communities.open.handle);
  await expect(about(page).getByRole('heading')).toHaveText([world.communities.open.handle, 'Before you post', 'Rules']);
  await expect(about(page)).toContainText('Read the rules before you post.');
  await expect(about(page)).toContainText('Local news that matters to the fediverse.');
  await expect(about(page).getByText('No harassment, slurs or dogpiling.')).toBeVisible();
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(about(page)).toBeHidden();
  await page.getByRole('button', { name: 'About this community' }).click();
  const info = page.getByRole('dialog', { name: 'About this community' });
  await expect(info).toContainText('Be civil');
  // The rail's hidden copy has the same footnote: each copy's link goes to its own note.
  const note = (await info.locator('.footnote-ref a').getAttribute('href'))!;
  await expect(page.locator(`[id="${note.slice(1)}"]`)).toHaveCount(1);
  await expect(info.locator(`[id="${note.slice(1)}"]`)).toContainText('Many on one.');
  await page.close();
});

test('a remote community’s own description shows beside the form, as safe as on its page', async () => {
  const page = await start(poster);
  await choose(page, world.communities.remote.handle);
  const panel = about(page).locator('.cm-about');
  await expect(panel).toContainText('Gadgets, old and new.');
  await expect(panel.getByRole('heading', { name: 'Rules' })).toBeVisible();
  await expect(panel.getByRole('listitem')).toHaveText(['No sales.', 'Say what broke.']);
  await expect(panel.locator('script')).toHaveCount(0);
  await expect(panel.locator('[src^="https://pictures.test"]')).toHaveCount(0);
  const shown = await panel.innerText();
  await gotoHydrated(page, `/c/${world.communities.remote.handle}`);
  expect(await page.locator('.cm-about').innerText()).toBe(shown);
  await page.close();
});

test('one that marks every post NSFW says so, and the mark cannot be taken off', async () => {
  const page = await start(poster);
  for (const { handle } of [world.communities.adult, world.communities.gated]) {
    await choose(page, handle);
    const nsfw = page.getByRole('button', { name: 'NSFW' });
    await expect(nsfw).toHaveAttribute('aria-pressed', 'true');
    await expect(nsfw).toBeDisabled();
    await expect(page.getByText('This community marks every post NSFW.').filter({ visible: true })).toHaveCount(1);
  }
  await choose(page, world.communities.open.handle);
  await expect(page.getByRole('button', { name: 'NSFW' })).toHaveAttribute('aria-pressed', 'false');
  await page.close();
});

test('an age-gated community is not there for someone who has not declared 16+, nor is anything said of it', async () => {
  const { open, adult, gated } = world.communities;
  const page = await start(young);
  await openChooser(page);
  await expect(community(page, open.handle)).toBeEnabled();
  for (const { handle } of [adult, gated]) await expect(community(page, handle)).toHaveCount(0);
  await page.keyboard.press('Escape');
  // Its panel, asked for the way the page asks for another's: an answer without one.
  const call = page.waitForRequest((request) => request.url().includes('/_serverFn/') && request.url().includes(open.id));
  await choose(page, open.handle);
  const address = (await call).url();
  for (const gate of [adult, gated]) {
    const answer = await page.evaluate(
      async (target) => {
        const response = await fetch(target);
        return { status: response.status, text: await response.text() };
      },
      address.replace(open.id, gate.id),
    );
    expect(answer.status).toBe(200);
    expect(answer.text).not.toContain(gate.handle.split('@')[0]);
  }
  await gotoHydrated(page, `/submit?community=${adult.handle}`);
  await expect(pill(page)).toHaveText('Choose community');
  await page.close();
});

test('a moderator can choose the community that is closed to others', async () => {
  const page = await start(moderator);
  await choose(page, world.communities.staff.handle);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeEnabled();
  await page.close();
});

test('with nothing found it says so over the directory, which keeps what was written for the next Create post', async () => {
  const page = await start(poster);
  await title(page).fill('Kept while browsing');
  await openChooser(page);
  await page.keyboard.type('zzzz no such community');
  await expect(group(page, 'No community matches').getByRole('option')).toHaveText([/^Browse all communities/]);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/communities');
  await gotoHydrated(page, `/submit?community=${world.communities.open.handle}`);
  await expect(title(page)).toHaveValue('Kept while browsing');
  await expect(pill(page)).toHaveAccessibleName(`Community: ${world.communities.open.handle}`);
  await page.close();
});

test('the open list passes axe and reads at 4.5:1 or more in light and dark', async ({ browser, baseURL }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ baseURL, colorScheme, storageState: await poster.storageState() });
    const page = await context.newPage();
    await gotoHydrated(page, '/submit');
    await openChooser(page);
    await page.keyboard.type('kettle');
    const row = page.getByRole('option', { name: 'Kettle Watchers' });
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map(({ finished }) => finished)));
    for (const part of await row.locator('.cmp-row .muxui-text').all())
      expect(await contrast(part), colorScheme).toBeGreaterThanOrEqual(4.5);
    const { violations } = await new AxeBuilder({ page })
      .include('[role="listbox"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      // A row is named by its name and described by the rest, so its name is not all of its text.
      .disableRules(['label-content-name-mismatch'])
      .analyze();
    expect(violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target.join(' ')) }))).toEqual([]);
    await context.close();
  }
});
