import { expect, test, type Browser, type Page, type Request } from '@playwright/test';
import { landed, signIn } from '../auth/support.ts';
import { cookieHeader } from '../support/cookies.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { seedAdm, signInAdmin } from './support.ts';

// The admin Sidebar tab (mocks A and C): with no layout the sidebar is today's; an admin reorders, hides, renames and
// adds a link with an icon and a section, saves, and each kind of reader sees the result in the column, the rail's
// site menu and the phone drawer; the moves work by keyboard and by dragging, and say where a row went; leaving with a
// draft asks first; a member's save is refused by the server; Restore default brings today's sidebar back. The sidebar is on
// every page, so this is a serial spec; it takes the layout away before and after.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial', timeout: 120_000 });

type Account = { name: string; password: string };
type Seeded = { admin: Parameters<typeof signInAdmin>[1]; member: Account };

let seeded: Seeded;
let admin: Page;
test.beforeAll(async ({ browser }) => {
  seeded = seedAdm('e2e-sidebar') as Seeded;
  admin = await (await browser.newContext()).newPage();
  await signInAdmin(admin, seeded.admin);
});
test.afterAll(async () => {
  seedAdm('sidebar-reset');
  await admin.context().close();
});

async function visitor(browser: Browser) {
  return (await browser.newContext()).newPage();
}

async function member(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/auth/sign-in');
  await signIn(page, seeded.member.name, seeded.member.password);
  await landed(page, '/');
  return page;
}

/** The column's links in order, as label and address, leaving out the communities' rows (which vary with the data). */
async function columnLinks(page: Page) {
  const links = page.locator('.pb-app__side .pb-nav a.muxui-sidebar__nav-link');
  const all = await links.evaluateAll((each) =>
    each.map((link) => ({
      href: link.getAttribute('href') ?? '',
      label: link.querySelector('.muxui-sidebar__nav-label')?.textContent ?? '',
    })),
  );
  return all.filter(({ href }) => !href.startsWith('/c/'));
}
const editor = '/admin/sidebar';
const row = (page: Page, name: string) => page.getByTestId('sidebar-editor-row').filter({ has: page.getByText(name, { exact: true }) });
const live = (page: Page) => page.locator('.se-live');
async function options(page: Page, name: string, item: string) {
  await page.getByRole('button', { name: `Options for ${name}`, exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
  // The menu fades out; the next one opens once it has gone.
  await expect(page.getByRole('menu')).toHaveCount(0);
}

test('with no layout saved, every reader gets the sidebar as shipped', async ({ browser }) => {
  const page = await visitor(browser);
  await gotoHydrated(page, '/');
  expect((await columnLinks(page)).map(({ href }) => href)).toEqual([
    '/',
    '/local',
    '/communities',
    '/about',
    '/rules',
    '/privacy',
    '/terms',
    '/instances',
  ]);
  // Edit sidebar is for admins only.
  await expect(page.getByRole('button', { name: 'Edit sidebar' })).toHaveCount(0);
  await page.context().close();
  await gotoHydrated(admin, '/');
  expect((await columnLinks(admin)).map(({ href }) => href)).toEqual([
    '/',
    '/subscribed',
    '/local',
    '/saved',
    '/admin/reports',
    '/communities',
    '/about',
    '/rules',
    '/privacy',
    '/terms',
    '/instances',
  ]);
});

let saveRequest: { url: string; headers: Record<string, string>; body: Buffer } | undefined;

test('an admin reorders, hides, renames and adds a link and a section; each reader sees the saved sidebar', async ({ browser }) => {
  await gotoHydrated(admin, editor);
  await expect(admin.getByRole('heading', { level: 1, name: 'Sidebar' })).toBeVisible();
  await expect(admin.getByTestId('sidebar-unsaved')).toHaveCount(0);

  // Reorder by keyboard: Local above Subscribed and Home, focus staying on the button that still works.
  const localUp = admin.getByRole('button', { name: 'Move Local up', exact: true });
  await localUp.focus();
  await admin.keyboard.press('Enter');
  await expect(live(admin)).toHaveText('Local, position 2 of 5');
  await expect(localUp).toBeFocused();
  await admin.keyboard.press('Enter');
  await expect(live(admin)).toHaveText('Local, position 1 of 5');
  await expect(localUp).toBeDisabled();
  await expect(admin.getByRole('button', { name: 'Move Local down', exact: true })).toBeFocused();

  // Hide Saved and Instances; rename Home, with no icon.
  await options(admin, 'Saved', 'Hide');
  await expect(live(admin)).toHaveText('Saved hidden');
  await options(admin, 'Instances', 'Hide');
  await expect(row(admin, 'Instances')).toContainText('Hidden');
  await options(admin, 'Home', 'Edit');
  const home = admin.getByRole('dialog', { name: 'Edit Home' });
  await home.getByRole('textbox', { name: 'Label' }).fill('Start');
  await home.getByRole('option', { name: 'No icon', exact: true }).click();
  await home.getByRole('button', { name: 'Done' }).click();
  await expect(row(admin, 'Start')).toBeVisible();

  // A link for signed-in readers, with an icon, opening in a new tab; the address says where it goes as it is typed.
  await admin.getByRole('button', { name: 'Add link', exact: true }).click();
  const link = admin.getByRole('dialog', { name: 'Add link' });
  await link.getByRole('textbox', { name: 'Label' }).fill('Wiki');
  const address = link.getByRole('textbox', { name: 'Address' });
  await address.fill('wiki');
  await link.getByRole('button', { name: 'Add link' }).click();
  await expect(link.getByText('Enter a path starting with / or an address starting with https://.')).toBeVisible();
  await address.fill('https://wiki.example');
  await expect(link.getByText('External: opens wiki.example.')).toBeVisible();
  await link.getByRole('searchbox', { name: 'Search icons' }).fill('book');
  await link.getByRole('option', { name: 'book open', exact: true }).click();
  await link.getByText('Open in a new tab').click();
  await link.getByText('Signed-in readers', { exact: true }).click();
  await expect(link.getByRole('radio', { name: 'Signed-in readers' })).toBeChecked();
  await link.getByRole('button', { name: 'Add link' }).click();
  await expect(link).toBeHidden();
  await expect(live(admin)).toHaveText('Wiki added');
  await expect(row(admin, 'Wiki')).toContainText('Signed in');

  // A section for everyone, with an internal link added from its empty row.
  await admin.getByRole('button', { name: 'Add section', exact: true }).click();
  const section = admin.getByRole('dialog', { name: 'Add section' });
  await section.getByRole('textbox', { name: 'Heading' }).fill('Get involved');
  await section.getByRole('button', { name: 'Add section' }).click();
  await admin.locator('.se-empty').getByRole('button', { name: 'Add link' }).click();
  const volunteer = admin.getByRole('dialog', { name: 'Add link' });
  await volunteer.getByRole('textbox', { name: 'Label' }).fill('Volunteer');
  await volunteer.getByRole('textbox', { name: 'Address' }).fill('/volunteer');
  await expect(volunteer.getByText('Internal: a page on this site.')).toBeVisible();
  await expect(volunteer.getByRole('combobox', { name: 'Section' })).toHaveValue(/^section-/);
  await volunteer.getByRole('button', { name: 'Add link' }).click();
  await expect(admin.getByTestId('sidebar-unsaved')).toHaveText('7 unsaved changes');

  // The preview follows the draft, by kind of reader.
  const preview = admin.getByTestId('sidebar-preview');
  await admin.getByRole('tab', { name: 'Signed out', exact: true }).click();
  await expect(preview).toHaveAttribute('data-viewer', 'out');
  await expect(preview.locator('a.muxui-sidebar__nav-link', { hasText: 'Wiki' })).toHaveCount(0);
  await expect(preview.locator('a.muxui-sidebar__nav-link', { hasText: 'Volunteer' })).toHaveCount(1);

  admin.on('request', (request: Request) => {
    if (request.method() === 'POST' && request.url().includes('/_serverFn/') && !saveRequest)
      saveRequest = { url: request.url(), headers: request.headers(), body: request.postDataBuffer() ?? Buffer.alloc(0) };
  });
  const save = admin.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(save).toHaveAttribute('aria-busy', 'true');
  await expect(admin.getByRole('status').filter({ hasText: 'Sidebar saved.' })).toBeVisible();
  await expect(admin.getByTestId('sidebar-unsaved')).toHaveCount(0);
  // The save is one private modlog row, which the admin's modlog shows.
  await gotoHydrated(admin, '/modlog');
  await expect(admin.getByTestId('modlog-entry').first()).toContainText('Changed site settings');

  // A visitor: Start after Local, no Wiki, Get involved with Volunteer, and no Instances.
  const out = await visitor(browser);
  await gotoHydrated(out, '/');
  expect(await columnLinks(out)).toEqual(
    [
      { href: '/local', label: 'Local' },
      { href: '/', label: 'Start' },
      { href: '/communities', label: 'Browse all communities' },
      { href: '/about', label: 'About' },
      { href: '/rules', label: 'Code of conduct' },
      { href: '/privacy', label: 'Privacy' },
      { href: '/terms', label: 'Terms' },
      { href: '/volunteer', label: 'Volunteer' },
    ].filter(({ href }) => !href.startsWith('/c/')),
  );
  await expect(out.locator('.pb-app__side a[href="/volunteer"]')).toHaveCount(1);
  expect(await out.content()).not.toContain('wiki.example');
  await out.context().close();

  // A member: Wiki too, in a new tab, and still no Saved.
  const reader = await member(browser);
  const links = await columnLinks(reader);
  expect(links.map(({ label }) => label)).toEqual([
    'Local',
    'Start',
    'Subscribed',
    'Wiki',
    'Browse all communities',
    'About',
    'Code of conduct',
    'Privacy',
    'Terms',
    'Volunteer',
  ]);
  const wiki = reader.locator('.pb-app__side a.muxui-sidebar__nav-link[href="https://wiki.example"]');
  await expect(wiki).toHaveAttribute('target', '_blank');
  await expect(wiki).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(wiki.locator('.lucide-book-open')).toHaveCount(1);
  // The phone drawer draws the same list.
  await reader.setViewportSize({ width: 390, height: 844 });
  await gotoHydrated(reader, '/');
  await reader.getByRole('button', { name: 'Open navigation' }).click();
  const drawer = reader.getByRole('dialog', { name: 'Navigation' });
  await expect(drawer.locator('a[href="https://wiki.example"]')).toBeVisible();
  await expect(drawer.locator('a[href="/saved"]')).toHaveCount(0);
  await reader.context().close();

  // Staff, folded into the rail: the site menu follows the site section, without Instances.
  await admin.context().addCookies([{ name: 'feddit_core_side', value: 'rail', url: new URL(admin.url()).origin }]);
  await gotoHydrated(admin, '/');
  await expect(admin.locator('.pb-app__side')).toContainText('Moderation');
  await admin.locator('.pb-side__foot').getByRole('button').click();
  const siteMenu = admin.getByRole('menu');
  await expect(siteMenu.getByRole('menuitem')).toHaveText(['About', 'Code of conduct', 'Privacy', 'Terms']);
  await admin.keyboard.press('Escape');
  await admin.context().addCookies([{ name: 'feddit_core_side', value: 'open', url: new URL(admin.url()).origin }]);
});

test('a move past a section edge says the section; leaving with a draft asks first; Discard drops it', async () => {
  await gotoHydrated(admin, editor);
  const up = admin.getByRole('button', { name: 'Move Volunteer up', exact: true });
  await up.focus();
  await admin.keyboard.press('Space');
  await expect(live(admin)).toHaveText(/^Volunteer, in .+, position 6 of 6$/);
  await expect(up).toBeFocused();
  await expect(admin.getByTestId('sidebar-unsaved')).toHaveText('1 unsaved change');

  await admin.getByRole('link', { name: 'Pages', exact: true }).click();
  const leave = admin.getByRole('dialog', { name: 'Leave with unsaved changes?' });
  await expect(leave).toContainText('Your change stays as a draft in this tab');
  await leave.getByRole('button', { name: 'Stay' }).click();
  await expect(admin).toHaveURL(/\/admin\/sidebar$/);

  await admin.getByRole('button', { name: 'Discard changes' }).click();
  await expect(admin.getByTestId('sidebar-unsaved')).toHaveCount(0);
  await admin.getByRole('link', { name: 'Pages', exact: true }).click();
  await expect(admin).toHaveURL(/\/admin\/pages$/);
});

test("a member is refused the page and the server refuses the member's save", async ({ browser }) => {
  expect(saveRequest, 'the admin saved through a server function').toBeDefined();
  const reader = await member(browser);
  await gotoHydrated(reader, '/');
  await expect(reader.getByRole('button', { name: 'Edit sidebar' })).toHaveCount(0);
  await expect(reader.locator('a[href="/admin/sidebar"]')).toHaveCount(0);
  const response = await reader.goto(editor);
  expect(response?.status()).toBe(403);
  await expect(reader.getByTestId('sidebar-editor-row')).toHaveCount(0);
  const { url, headers, body } = saveRequest!;
  const kept = Object.fromEntries(Object.entries(headers).filter(([name]) => !['cookie', 'content-length', 'host'].includes(name)));
  const answer = await reader.request.post(url, { headers: { ...kept, cookie: await cookieHeader(reader.context()) }, data: body });
  expect(await answer.text()).toContain('auth.admin_required');
  await reader.context().close();
  // Nothing changed: the visitor still sees the saved layout.
  const out = await visitor(browser);
  await gotoHydrated(out, '/');
  await expect(out.locator('.pb-app__side a[href="/volunteer"]')).toHaveCount(1);
  await out.context().close();
});

test('an admin edits the sidebar in its own place: moves a row by keyboard from its Options, saves, and sees it', async () => {
  await gotoHydrated(admin, '/');
  const edit = admin.locator('.pb-app__side').getByRole('button', { name: 'Edit sidebar' });
  await edit.click();
  const inline = admin.getByTestId('sidebar-inline-editor');
  await expect(inline.getByTestId('sidebar-editor-row').first()).toBeVisible();
  // The rows' own Move buttons are in Options here.
  await expect(inline.getByRole('button', { name: /^Move .* up$/ })).toHaveCount(0);
  const options = inline.getByRole('button', { name: 'Options for Subscribed', exact: true });
  await options.focus();
  await admin.keyboard.press('Enter');
  const menu = admin.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Move up' })).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Move up' }).focus();
  await admin.keyboard.press('Enter');
  await expect(inline.locator('.se-live')).toHaveText('Subscribed, position 2 of 6');
  await expect(options).toBeFocused();
  await expect(inline.getByTestId('sidebar-inline-unsaved')).toHaveText('1 unsaved change');
  const save = inline.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(save).toHaveAttribute('aria-busy', 'true');
  await expect(inline).toHaveCount(0);
  await expect(edit).toBeFocused();
  expect((await columnLinks(admin)).slice(0, 3).map(({ label }) => label)).toEqual(['Local', 'Subscribed', 'Start']);

  // Cancel drops the draft.
  await edit.click();
  await inline.getByRole('button', { name: 'Options for Local', exact: true }).click();
  await admin.getByRole('menuitem', { name: 'Hide' }).click();
  await inline.getByRole('button', { name: 'Cancel' }).click();
  await expect(inline).toHaveCount(0);
  await gotoHydrated(admin, editor);
  await expect(admin.getByTestId('sidebar-unsaved')).toHaveCount(0);

  // Folded into the rail, and in the phone drawer, Edit sidebar opens the settings page.
  const origin = new URL(admin.url()).origin;
  await admin.context().addCookies([{ name: 'feddit_core_side', value: 'rail', url: origin }]);
  await gotoHydrated(admin, '/');
  await expect(admin.locator('.pb-side__edit a[href="/admin/sidebar"]')).toHaveAttribute('aria-label', 'Edit sidebar');
  await admin.context().addCookies([{ name: 'feddit_core_side', value: 'open', url: origin }]);
  await admin.setViewportSize({ width: 390, height: 844 });
  await gotoHydrated(admin, '/');
  await admin.getByRole('button', { name: 'Open navigation' }).click();
  await expect(admin.getByRole('dialog', { name: 'Navigation' }).getByRole('link', { name: 'Edit sidebar' })).toHaveAttribute(
    'href',
    '/admin/sidebar',
  );
  await admin.setViewportSize({ width: 1280, height: 720 });
});

test('an admin drags a row by its handle into another section, moves it on with the arrow keys, saves, and sees it', async () => {
  // Tall enough for the whole list.
  await admin.setViewportSize({ width: 1280, height: 1000 });
  await gotoHydrated(admin, '/');
  await admin.locator('.pb-app__side').getByRole('button', { name: 'Edit sidebar' }).click();
  const inline = admin.getByTestId('sidebar-inline-editor');
  const handle = inline.getByRole('button', { name: 'Move Wiki', exact: true });
  await expect(handle).toBeVisible();
  const from = (await handle.boundingBox())!;
  const to = (await row(admin, 'Volunteer').boundingBox())!;
  const x = from.x + from.width / 2;
  await admin.mouse.move(x, from.y + from.height / 2);
  await admin.mouse.down();
  await admin.mouse.move(x, to.y + to.height / 2, { steps: 10 });
  // The list shows where it lands; the draft changes with the drop.
  await expect(inline.getByTestId('sidebar-editor-row').last()).toContainText('Wiki');
  await expect(inline.getByTestId('sidebar-inline-unsaved')).toHaveCount(0);
  await admin.mouse.up();
  await expect(inline.locator('.se-live')).toHaveText('Wiki, in Get involved, position 2 of 2');
  await expect(inline.getByTestId('sidebar-inline-unsaved')).toHaveText('1 unsaved change');

  await expect(handle).toBeFocused();
  await admin.keyboard.press('ArrowUp');
  await expect(inline.locator('.se-live')).toHaveText('Wiki, position 1 of 2');
  await expect(handle).toBeFocused();
  await inline.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(inline).toHaveCount(0);
  await gotoHydrated(admin, '/');
  expect((await columnLinks(admin)).slice(-2).map(({ label }) => label)).toEqual(['Wiki', 'Volunteer']);
  await admin.setViewportSize({ width: 1280, height: 720 });
});

test('rows glide as they change places, the held one stays under the pointer, and under reduced motion nothing moves by itself', async () => {
  await gotoHydrated(admin, editor);
  /** Presses `name` in the page, and answers with the rows under way two frames on. */
  const pressed = (name: string) =>
    admin.getByRole('button', { name, exact: true }).evaluate(async (button: HTMLElement) => {
      button.click();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return [...document.querySelectorAll('.se-list > li')]
        .filter((item) => item.getAnimations().length > 0)
        .map((item) => item.getAttribute('data-item'));
    });
  const atRest = async () => {
    await expect(admin.locator('.se-list > [data-gliding]')).toHaveCount(0);
    expect(
      await admin.locator('.se-list > li').evaluateAll((items) => items.map((item) => item.getAttribute('style')).filter(Boolean)),
    ).toEqual([]);
  };
  // The row after Local makes room for it.
  const next = await admin.locator('.se-list > [data-item="local"] + li').getAttribute('data-item');
  expect(await pressed('Move Local down')).toEqual([next, 'local']);
  await atRest();

  const handle = admin.getByRole('button', { name: 'Move Local', exact: true });
  const from = (await handle.boundingBox())!;
  const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
  await admin.mouse.move(x, y);
  await admin.mouse.down();
  for (const by of [12, 30, 47]) {
    await admin.mouse.move(x, y + by);
    expect((await handle.boundingBox())!.y - from.y).toBeCloseTo(by, 0);
  }
  await admin.keyboard.press('Escape');
  await admin.mouse.up();
  await atRest();
  expect((await handle.boundingBox())!.y).toBeCloseTo(from.y, 0);

  await admin.emulateMedia({ reducedMotion: 'reduce' });
  expect(await pressed('Move Local up')).toEqual([]);
  await atRest();
  await admin.emulateMedia({ reducedMotion: null });
  // Back where it began, so nothing is unsaved.
  await expect(admin.getByTestId('sidebar-unsaved')).toHaveCount(0);
});

test('Restore default, after a danger confirmation, brings back the sidebar as shipped', async ({ browser }) => {
  await gotoHydrated(admin, editor);
  await admin.getByRole('button', { name: 'Restore default', exact: true }).click();
  const confirm = admin.getByRole('dialog', { name: 'Restore the default sidebar?' });
  await confirm.getByRole('button', { name: 'Restore default' }).click();
  await expect(admin.getByRole('status').filter({ hasText: 'The default sidebar is back.' })).toBeVisible();
  await expect(row(admin, 'Home')).toBeVisible();
  await expect(admin.getByTestId('sidebar-editor-row').filter({ hasText: 'Wiki' })).toHaveCount(0);
  const out = await visitor(browser);
  await gotoHydrated(out, '/');
  expect((await columnLinks(out)).map(({ href }) => href)).toEqual([
    '/',
    '/local',
    '/communities',
    '/about',
    '/rules',
    '/privacy',
    '/terms',
    '/instances',
  ]);
  await out.context().close();
  // In the same page: a change saved, then Restore default again, leaves no draft behind.
  await options(admin, 'Local', 'Hide');
  await admin.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(admin.getByRole('status').filter({ hasText: 'Sidebar saved.' })).toBeVisible();
  await admin.getByRole('button', { name: 'Restore default', exact: true }).click();
  await admin.getByRole('dialog', { name: 'Restore the default sidebar?' }).getByRole('button', { name: 'Restore default' }).click();
  await expect(admin.getByRole('status').filter({ hasText: 'The default sidebar is back.' })).toBeVisible();
  await expect(admin.getByTestId('sidebar-unsaved')).toHaveCount(0);
  await expect(row(admin, 'Local')).not.toContainText('Hidden');
});
