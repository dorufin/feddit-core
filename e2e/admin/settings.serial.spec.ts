import { expect, test, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { closePools } from '../../packages/core/src/db/pools.ts';
import { readSetting } from '../../packages/core/src/settings/read.ts';
import { seedSetting } from '../../packages/core/src/testing/seed-a.ts';
import type { SiteBrand } from '../../packages/schema/src/site-settings.ts';
import type { Admin } from '../auth/support.ts';
import { toFinish } from '../auth/sign-up-support.ts';
import { expectAccessible, expectAccessibleOnPhone, landed, signIn, unique } from '../auth/support.ts';
import { gotoHydrated, recordConsole } from '../support/route-marker.ts';
import { postLimitBaseline } from '../composer/limit.ts';
import { seedAdm, signInAdmin } from './support.ts';

// The admin Settings and Registration tabs on the built server and the lane database: saving, the brand, the kill
// switches, invites, and who may see the pages. The steps share one signed-in admin, so they run in order.
// It saves site settings every page reads, so it is a serial spec (e2e/playwright.config.ts).
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });

let admin: Admin;
let member: { name: string; password: string };
let page: Page;
test.beforeAll(async ({ browser }) => {
  ({ admin, member } = seedAdm('e2e') as { admin: Admin; member: { name: string; password: string } });
  page = await (await browser.newContext()).newPage();
  await signInAdmin(page, admin);
});
test.afterAll(async () => {
  await page.context().close();
  await closePools();
});

/**
 * Puts the live site's theme on until the test ends, for the tests that run axe on a refused field: Mux UI's own light
 * palette, which a site with no brand has, draws its red text at 4.35:1 on a section's container (Feddit's, 4.75:1).
 */
const wearFeddit = () => seedSetting('site.brand', 'feddit');
let brand: SiteBrand;
test.beforeEach(async () => void (brand = await readSetting('site.brand')));
test.afterEach(() => seedSetting('site.brand', brand));

test('the settings page loads for an admin, in the shell, with no hydration problems', async () => {
  const console = recordConsole(page);
  await gotoHydrated(page, '/admin/settings');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name: 'Settings' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByText(/\d+ of \d+ accounts used/)).toBeVisible();
  await expectAccessible(page);
  expect(console.hydrationProblems()).toEqual([]);
});

test('at 1028px wide no field or section reaches past the column', async () => {
  const before = page.viewportSize();
  await page.setViewportSize({ width: 1028, height: 900 });
  try {
    await gotoHydrated(page, '/admin/settings');
    const past = await page.locator('main .pb-page').evaluate((column) => {
      const edge = column.getBoundingClientRect().right - parseFloat(getComputedStyle(column).paddingRight);
      return [...column.querySelectorAll('input:not([type="hidden"]), textarea, select, .pb-section')]
        .filter((field) => field.getBoundingClientRect().width > 0 && field.getBoundingClientRect().right > edge + 0.5)
        .map((field) => field.getAttribute('name') || field.id || field.className);
    });
    expect(past).toEqual([]);
  } finally {
    if (before) await page.setViewportSize(before);
  }
});

test('the saved name is the sidebar brand and the title suffix, and the software name appears nowhere', async () => {
  await gotoHydrated(page, '/admin/settings');
  await page.getByLabel('Site name').fill('Test Feddit');
  await page.getByLabel('Description').fill('A test instance.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/saved=/);
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await expect(page.locator('.pb-brand')).toHaveAccessibleName('Test Feddit');
  await expect(page).toHaveTitle(/· Test Feddit$/);
  expect(await page.locator('.pb-brand').textContent()).not.toMatch(/feddit-core/i);
  await expect(page.getByLabel('Site name')).toHaveValue('Test Feddit');
});

/** Whether a control's first line is what the window shows at that place, so no bar covers it. */
const uncovered = (control: Locator) =>
  control.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const at = document.elementFromPoint(box.x + box.width / 2, box.y + Math.min(box.height / 2, 18));
    return at !== null && (node.contains(at) || at.contains(node));
  });

for (const width of [1280, 390])
  test(`at ${width}px Save is in reach from the top of the page, and wrong values take the person to them with nothing typed lost`, async ({
    browser,
  }) => {
    await wearFeddit();
    const context = await asAdmin(browser, { viewport: { width, height: 844 } });
    const own = await context.newPage();
    await gotoHydrated(own, '/admin/settings');
    const save = own.getByRole('button', { name: 'Save changes' });
    const [description, email, wait] = [
      own.getByLabel('Description'),
      own.getByLabel('Contact email'),
      own.getByLabel('Minutes between posts'),
    ];
    await description.fill('Not saved yet.');
    await email.fill('not-an-email');
    await wait.fill('61');
    await own.evaluate(() => window.scrollTo(0, 0));
    expect(await uncovered(save)).toBe(true);
    await save.click();
    // Each wrong field is marked, and the first on the page has focus, with its message in sight.
    await expect(email).toBeFocused();
    await expect(email).toHaveAccessibleDescription('Check this value and try again.');
    expect(await uncovered(email)).toBe(true);
    await expect(own.getByText('Check this value and try again.').first()).toBeInViewport({ ratio: 1 });
    await expect(wait).toHaveAttribute('aria-invalid', 'true');
    await expect(own.getByRole('alert').filter({ hasText: 'Nothing was saved.' })).toBeInViewport({ ratio: 1 });
    // The rest of the form keeps what was typed, and nothing was posted.
    await expect(description).toHaveValue('Not saved yet.');
    expect(new URL(own.url()).search).toBe('');
    // The mark goes once the value is right, and the next Save goes on to the next one.
    await email.fill('');
    await expect(email).not.toHaveAttribute('aria-invalid', 'true');
    await save.click();
    await expect(wait).toBeFocused();
    await expect(wait).toHaveValue('61');
    expect(await uncovered(wait)).toBe(true);
    for (const colorScheme of ['light', 'dark'] as const) {
      await own.emulateMedia({ colorScheme });
      await (width === 390 ? expectAccessibleOnPhone(own) : expectAccessible(own));
    }
    // Past the sections it saves, Save is gone from the window.
    await own.getByRole('heading', { name: 'Kill switches' }).scrollIntoViewIfNeeded();
    await expect(save).not.toBeInViewport();
    await context.close();
  });

test('with scripts off a refused value opens the page at its field, with Save and the answer in reach', async ({ browser }) => {
  const context = await asAdmin(browser, { javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const plain = await context.newPage();
  await plain.goto('/admin/settings');
  const wait = plain.getByLabel('Minutes between posts');
  await wait.fill('61');
  await plain.getByRole('button', { name: 'Save changes' }).click();
  await plain.waitForURL(/\?error=settings\.invalid&field=posting\.wait_minutes$/);
  await expect(wait).toBeFocused();
  expect(await uncovered(wait)).toBe(true);
  await expect(wait).toHaveAccessibleDescription(/Check this value and try again\./);
  await expect(plain.getByRole('alert').filter({ hasText: 'Nothing was saved.' })).toBeInViewport({ ratio: 1 });
  expect(await uncovered(plain.getByRole('button', { name: 'Save changes' }))).toBe(true);
  // The same answer to a post made before the page's scripts ran.
  await gotoHydrated(page, new URL(plain.url()).pathname + new URL(plain.url()).search);
  await expect(page.getByLabel('Minutes between posts')).toBeFocused();
  expect(await uncovered(page.getByLabel('Minutes between posts'))).toBe(true);
  await context.close();
});

test('the post limit saves as two numbers', async () => {
  await gotoHydrated(page, '/admin/settings');
  const perHour = page.getByLabel('Posts per hour');
  const wait = page.getByLabel('Minutes between posts');
  await perHour.fill('12');
  await wait.fill('5');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/saved=/);
  await expect(perHour).toHaveValue('12');
  await expect(wait).toHaveValue('5');
  // Back to the e2e baseline, which the later specs post under.
  await perHour.fill(String(postLimitBaseline.perHour));
  await wait.fill(String(postLimitBaseline.wait));
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(wait).toHaveValue('0');
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
});

test('disallowed names save as a list, Try a name answers from the box, a wrong line is named, and sign-up refuses a listed name', async ({
  browser,
}) => {
  await wearFeddit();
  await gotoHydrated(page, '/admin/settings');
  const box = page.getByLabel('Disallowed names');
  const tryName = page.getByLabel('Try a name');
  const answer = page.locator('.adm-try').getByRole('status');
  // Names only this run uses, so no other spec's sign-up meets the list.
  const word = unique('listed');
  await box.fill(`${word}_whole\n*${word}_part*\n${word}_start*\n*${word}_end\n${word}*x\n`);
  for (const [name, says] of [
    ['Support', 'Always reserved'],
    [`${word}_whole`, 'On the list'],
    [`my_${word}_PART_1`, `Contains ${word}_part`],
    [`${word}_start_1`, `Starts with ${word}_start`],
    [`my_${word}_end`, `Ends with ${word}_end`],
    [`${word}_x`, `Matches ${word}*x`],
    ['no spaces', 'Use letters, numbers and underscores, 50 at most.'],
    [word, 'This name could be used.'],
  ] as const) {
    await tryName.fill(name);
    await expect(answer, name).toHaveText(says);
  }
  // Enter in it does not save the form.
  await tryName.press('Enter');
  expect(new URL(page.url()).search).toBe('');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/saved=/);
  const saved = `${word}_whole\n*${word}_part*\n${word}_start*\n*${word}_end\n${word}*x`;
  await expect(box).toHaveValue(saved);

  // A wrong line stops the save where it is, so the rest of the form keeps what was typed.
  await gotoHydrated(page, '/admin/settings');
  await page.getByLabel('Description').fill('Not saved yet.');
  await box.fill(`mayor\n\ntown crier\n*`);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(box).toBeFocused();
  await expect(box).toHaveAccessibleDescription(/Line 3 has a space\.\s*Line 4 covers every name\./);
  await expect(page.getByLabel('Description')).toHaveValue('Not saved yet.');
  await expectAccessible(page);
  await box.fill('mayor');
  await expect(box).not.toHaveAttribute('aria-invalid', 'true');

  // With scripts off the server names it, the box keeps what was typed, and Try a name is not there.
  const context = await asAdmin(browser, { javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto('/admin/settings');
  await expect(plain.getByLabel('Try a name')).toBeHidden();
  const plainBox = plain.getByLabel('Disallowed names');
  await expect(plainBox).toHaveValue(saved);
  await plainBox.fill('mayor\ntown crier');
  await plain.getByRole('button', { name: 'Save changes' }).click();
  await plain.waitForURL(/error=settings.invalid/);
  await expect(plain.getByText('Line 2 has a space.')).toBeVisible();
  await expect(plainBox).toHaveValue('mayor\ntown crier');
  await context.close();

  await gotoHydrated(page, '/admin/registration');
  await page.getByRole('textbox', { name: 'Label' }).fill(word);
  await page.getByRole('button', { name: 'Create' }).click();
  const invite = (await page.getByTestId('invite-code').textContent()) ?? '';
  const visitor = await (await browser.newContext()).newPage();
  await toFinish(visitor, `${word}@example.test`, { invite });
  await visitor.getByLabel('Username').fill(`my_${word}_part`);
  await visitor.getByLabel('Day').fill('2');
  await visitor.getByLabel('Month').selectOption({ label: 'June' });
  await visitor.getByLabel('Year').fill('1990');
  await visitor.getByRole('checkbox', { name: /^I agree to the Terms/ }).focus();
  await visitor.keyboard.press('Space');
  await visitor.getByRole('button', { name: 'Create account' }).click();
  await expect(visitor.getByLabel('Username')).toHaveAccessibleDescription(/This name is reserved\. Choose another\./);
  await visitor.context().close();
});

test('every kill switch is a row with its state, what pausing does and one button', async () => {
  await gotoHydrated(page, '/admin/settings');
  for (const [key, label] of [
    ['registration.enabled', 'Registration'],
    ['posting.enabled', 'Posting'],
    ['uploads.enabled', 'Image uploads'],
    ['remote_media.enabled', 'Remote media'],
    ['inbox.enabled', 'Inbox'],
    ['delivery.enabled', 'Sending and fetching'],
    ['api.enabled', 'API'],
  ] as const) {
    const row = page.locator(`[data-switch="${key}"]`);
    await expect(row.getByText(label, { exact: true })).toBeVisible();
    await expect(row.getByRole('button')).toHaveCount(1);
    // What pausing does is the button's description.
    await expect(row.getByRole('button')).toHaveAccessibleDescription(/\S/);
  }
});

test('uploads are off until scanning is live: the row says so and offers to turn them on, nothing more', async () => {
  await gotoHydrated(page, '/admin/settings');
  const row = page.locator('[data-switch="uploads.enabled"]');
  await expect(row).toContainText('Leave off until scanning is live.');
  await expect(row.getByRole('status')).toHaveText('Paused');
  await expect(row.getByRole('button', { name: 'Turn uploads on' })).toBeVisible();
});

test('a visitor signed out is sent to sign in, and a member without the admin role is told no', async ({ browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto('/admin/settings');
  await expect(visitor).toHaveURL(/\/auth\/sign-in\?redirect=%2Fadmin%2Fsettings/);
  await signIn(visitor, `@${member.name}`, member.password);
  await landed(visitor, '/admin/settings');
  await expect(visitor.getByRole('alert')).toHaveText('Only site admins can use this page.');
  await expect(visitor.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  // Each admin tab answers its denial as a 403, as the report queue does.
  for (const path of [
    '/admin/settings',
    '/admin/pages',
    '/admin/pages/rules/en',
    '/admin/reports',
    '/admin/bans',
    '/admin/peers',
    '/admin/media',
    '/admin/registration',
  ]) {
    const response = await visitor.goto(path);
    expect(response?.status(), path).toBe(403);
    await expect(visitor.getByRole('alert'), path).toBeVisible();
  }
  await visitor.context().close();
});

/** A context signed in as this spec's admin: scripts off, another language or a phone screen. */
const asAdmin = async (browser: Browser, options: BrowserContextOptions = {}) =>
  browser.newContext({ ...options, storageState: await page.context().storageState() });
const switchKeys = [
  'registration.enabled',
  'posting.enabled',
  'uploads.enabled',
  'remote_media.enabled',
  'inbox.enabled',
  'delivery.enabled',
  'api.enabled',
];
/** The switches that start off: uploads until scanning is live, the API until an admin turns it on. */
const offByDefault = new Set(['uploads.enabled', 'api.enabled']);
/** Each switch row's badge and button, in page order. */
const switchStates = (on: Page) =>
  on.locator('[data-switch]').evaluateAll((rows) => rows.map((row) => row.textContent?.replace(/\s+/g, ' ').trim() ?? ''));

test('Enter in a settings field saves the form and never flips a kill switch', async () => {
  for (const label of ['Site name', 'Account cap']) {
    await gotoHydrated(page, '/admin/settings');
    const before = await switchStates(page);
    await page.getByLabel(label, { exact: true }).press('Enter');
    await page.waitForURL(/saved=/);
    expect(await switchStates(page)).toEqual(before);
  }
});

test('a refused switch post changes nothing, and every row keeps showing its stored state', async () => {
  for (const key of switchKeys) {
    await gotoHydrated(page, '/admin/settings');
    const row = page.locator(`[data-switch="${key}"]`);
    const before = await switchStates(page);
    // A state the server refuses (a hand-made or stale post).
    await row.locator('input[name="state"]').evaluate((input: HTMLInputElement) => (input.value = 'maybe'));
    await row.getByRole('button').click();
    await page.waitForURL(/error=/);
    // Said in the switches' own section, where the page opens.
    await expect(page.locator('#switches').getByRole('alert').filter({ hasText: 'Nothing was saved.' })).toBeInViewport();
    expect(await switchStates(page)).toEqual(before);
    await expect(page.locator(`[data-switch="${key}"]`).getByText(offByDefault.has(key) ? 'Paused' : 'On', { exact: true })).toBeVisible();
  }
});

test('with scripts off the settings form posts plainly and saves', async ({ browser }) => {
  const context = await asAdmin(browser, { javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto('/admin/settings');
  await plain.getByLabel('Description').fill('Saved without scripts.');
  await plain.getByRole('button', { name: 'Save changes' }).click();
  await plain.waitForURL(/saved=/);
  await expect(plain.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await expect(plain.getByLabel('Description')).toHaveValue('Saved without scripts.');
  await context.close();
});

test('the registration meter reads the same on the server and in the browser', async ({ browser }) => {
  const context = await asAdmin(browser);
  const reader = await context.newPage();
  const console = recordConsole(reader);
  await gotoHydrated(reader, '/admin/registration');
  // The default cap is positive, so the meter shows.
  await expect(reader.getByRole('meter')).toHaveAccessibleName(/^Registered users \d+ \/ [\d,]+$/);
  await expectAccessible(reader);
  expect(console.hydrationProblems()).toEqual([]);
  await context.close();
});

test('with scripts off an invite is created and revoked by plain posts', async ({ browser }) => {
  const context = await asAdmin(browser, { javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto('/admin/registration');
  const label = `plain ${Date.now()}`;
  await plain.getByLabel('Label', { exact: true }).fill(label);
  await plain.getByRole('button', { name: 'Create' }).click();
  await expect(plain.getByTestId('invite-code')).toBeVisible();
  const row = () => plain.getByRole('list', { name: 'Invites' }).getByRole('listitem').filter({ hasText: label });
  await expect(row()).toContainText('Active');
  await row().getByRole('button', { name: 'Revoke' }).click();
  await expect(plain.getByTestId('invite-code')).toHaveCount(0);
  await expect(row()).toContainText('Revoked');
  await expect(row().getByRole('button', { name: 'Revoke' })).toHaveCount(0);
  await context.close();
});

test('a long invite label at phone width is cut short in its row, never widening the page', async ({ browser }) => {
  const context = await asAdmin(browser, { viewport: { width: 375, height: 800 } });
  const phone = await context.newPage();
  await gotoHydrated(phone, '/admin/registration');
  const label = `Invite-for-the-organisers-of-the-very-long-named-regional-community-group-${Date.now()}`;
  await phone.getByLabel('Label', { exact: true }).fill(label);
  await phone.getByRole('button', { name: 'Create' }).click();
  await expect(phone.getByTestId('invite-code')).toBeVisible();
  await expect(phone.getByRole('list', { name: 'Invites' }).getByRole('listitem').filter({ hasText: label })).toBeAttached();
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
  await context.close();
});
