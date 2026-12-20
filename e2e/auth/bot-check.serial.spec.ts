import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { signInAdmin } from '../admin/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';
import { checkSubmit } from './sign-up-support.ts';
import { landed, mailCount, mailedCode, unique, type Admin } from './support.ts';

// The sign-up bot check (core identity/bot-check/): the admin's Bot check page, saving and switching
// providers, and the sign-up page with Cloudflare Turnstile's published test keys, with scripts and
// without. Turning a check on changes every sign-up, so this runs in the serial project and the check
// goes back to none before and after. No request reaches a provider: the browser's requests off this
// site are aborted and Turnstile's script is a stand-in served here, and the server answers Turnstile's
// test secret itself (turnstile.ts). Turnstile is driven here, and reCAPTCHA v2's checkbox on Google's
// test keys (a stand-in script too); hCaptcha and reCAPTCHA's answers are covered against recorded
// answers in core's providers.test.ts.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });

const root = join(import.meta.dirname, '../..');
const seedBotCheck = (command: 'e2e' | 'turnstile' | 'recaptcha-v2' | 'broken' | 'reset'): unknown =>
  JSON.parse(execFileSync('node', ['packages/core/src/testing/seed-bot-check.ts', command], { cwd: root, encoding: 'utf8' }));

const TEST_SITE_KEY = '1x00000000000000000000AA';
const TEST_SECRET = '1x0000000000000000000000000000000AA';
const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const HC_SITE_KEY = '10000000-ffff-ffff-ffff-000000000001';
const HC_SECRET = '0x0000000000000000000000000000000000000000';
const forwardedFor = { 'x-forwarded-for': '198.51.100.71' };

let admin: Admin;
test.beforeAll(() => {
  ({ admin } = seedBotCheck('e2e') as { admin: Admin });
});
test.afterAll(() => {
  seedBotCheck('reset');
});

/**
 * Turnstile's stand-in: `render` hands out `tokens` in turn, one per render or reset, and the page can read
 * what it was rendered with and how often it was reset (window.botCheckStub).
 */
const turnstileStub = (tokens: string[]) => `
  window.botCheckStub = { options: null, resets: 0 };
  let next = 0;
  const give = () => setTimeout(() => window.botCheckStub.options.callback(${JSON.stringify(tokens)}[Math.min(next++, ${tokens.length - 1})]));
  window.turnstile = {
    render(container, options) { window.botCheckStub.options = options; give(); return 'w1'; },
    reset() { window.botCheckStub.resets += 1; give(); },
    remove() {},
  };
  window[new URL(document.currentScript.src).searchParams.get('onload')]();
`;

/**
 * reCAPTCHA v2's stand-in: `render` keeps the options, so the spec ticks the box by calling its callback
 * (window.botCheckStub.options.callback).
 */
const recaptchaStub = `
  window.botCheckStub = { options: null, resets: 0 };
  window.grecaptcha = {
    ready(callback) { callback(); },
    render(container, options) { window.botCheckStub.options = options; return 0; },
    reset() { window.botCheckStub.resets += 1; },
    execute() { return Promise.reject(new Error('not v3')); },
  };
  window[new URL(document.currentScript.src).searchParams.get('onload')]();
`;

/** A context whose requests stay on this site: each provider's script is a stand-in, anything else elsewhere is aborted. */
async function offline(browser: Browser, baseURL: string, options: { tokens: string[]; scripts?: boolean }): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: options.scripts ?? true, extraHTTPHeaders: forwardedFor });
  const here = new URL(baseURL).origin;
  await context.route(
    (url) => url.origin !== here,
    (route) => route.abort(),
  );
  // Registered last, so they answer first.
  await context.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: turnstileStub(options.tokens) }),
  );
  await context.route('https://www.google.com/recaptcha/**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: recaptchaStub }),
  );
  return context;
}

const botCheckRows = (page: Page) => page.getByRole('list', { name: 'Bot check' });
/** Chooses a radio by its label, as a pointer does (Mux UI draws the radio over a hidden input). */
const choose = (page: Page, group: string, option: string) =>
  page.getByRole('radiogroup', { name: group }).getByText(option, { exact: true }).click();

test('the admin sets up Turnstile, switches to hCaptcha keeping its keys, and back; secrets never come back', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await signInAdmin(page, admin);
  await gotoHydrated(page, '/admin/sign-in');
  await expect(botCheckRows(page).getByRole('listitem')).toContainText('Not set up');
  await botCheckRows(page).getByRole('link', { name: 'Set up' }).click();
  await landed(page, '/admin/sign-in/bot-check');
  await expect(page).toHaveTitle(/^Bot check · /);
  await expect(page.getByText('No check: sign-up asks nothing extra.')).toBeVisible();

  await choose(page, 'Provider', 'Cloudflare Turnstile');
  await expect(page.getByRole('link', { name: 'Open Cloudflare Turnstile' })).toHaveAttribute(
    'href',
    'https://dash.cloudflare.com/?to=/:account/turnstile',
  );
  // On without the secret: refused, and the field says so.
  await page.getByLabel('Site key').fill(TEST_SITE_KEY);
  await page.getByRole('button', { name: 'Save' }).click();
  await page.waitForURL(/error=settings\.invalid/);
  await expect(page.getByRole('alert').filter({ hasText: 'Nothing was saved.' })).toBeVisible();
  await expect(page.getByLabel('Site key')).toHaveValue(TEST_SITE_KEY);
  await page.getByLabel('Secret key').fill(TEST_SECRET);
  await page.getByRole('button', { name: 'Save' }).click();
  await page.waitForURL(/saved=/);
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await expect(page.getByText('Cloudflare Turnstile, on the email step of sign-up')).toBeVisible();
  await expect(page.getByText('Never shown again.')).toBeVisible();
  expect(await page.content()).not.toContain(TEST_SECRET);

  // Another provider: asked whether to keep Turnstile's keys, kept by default.
  await choose(page, 'Provider', 'hCaptcha');
  const previous = page.getByRole('radiogroup', { name: 'Keys for Cloudflare Turnstile' });
  await expect(previous.getByRole('radio', { name: 'Keep them, to switch back later' })).toBeChecked();
  await page.getByLabel('Site key').fill(HC_SITE_KEY);
  await page.getByLabel('Secret key').fill(HC_SECRET);
  await page.getByRole('button', { name: 'Save' }).click();
  await page.waitForURL(/saved=/);
  await expect(page.getByText('hCaptcha, on the email step of sign-up')).toBeVisible();
  const others = page.getByRole('list', { name: 'Other saved keys' });
  await expect(others.getByRole('listitem')).toHaveText(/Cloudflare Turnstile/);

  // Back to Turnstile on its kept keys, removing hCaptcha's on the way.
  await choose(page, 'Provider', 'Cloudflare Turnstile');
  await expect(page.getByText('Never shown again.')).toBeVisible();
  await choose(page, 'Keys for hCaptcha', 'Remove them');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.waitForURL(/saved=/);
  await expect(page.getByText('Cloudflare Turnstile, on the email step of sign-up')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Other saved keys' })).toHaveCount(0);
  expect(await page.content()).not.toContain(HC_SECRET);

  await gotoHydrated(page, '/admin/sign-in');
  await expect(botCheckRows(page).getByRole('listitem')).toContainText('On');
  await expect(botCheckRows(page).getByRole('listitem')).toContainText('Cloudflare Turnstile');
  await page.context().close();
});

test('sign-up with Turnstile: its widget asks only when unsure, a refused token is reset, and the next one goes through', async ({
  browser,
  baseURL,
}) => {
  seedBotCheck('turnstile');
  const context = await offline(browser, baseURL ?? '', { tokens: ['not-the-dummy-token', DUMMY_TOKEN] });
  const page = await context.newPage();
  const loaded = await page.goto('/auth/sign-up', { waitUntil: 'commit' });
  expect(loaded?.headers()['content-security-policy-report-only']).toContain("script-src 'self' https://challenges.cloudflare.com");
  await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
  await expect
    .poll(() => page.evaluate(() => JSON.stringify((window as { botCheckStub?: { options: unknown } }).botCheckStub?.options ?? null)))
    .toContain(`"sitekey":"${TEST_SITE_KEY}"`);
  const options = await page.evaluate(
    () => (window as unknown as { botCheckStub: { options: Record<string, unknown> } }).botCheckStub.options,
  );
  expect(options).toMatchObject({ appearance: 'interaction-only', action: 'signup', 'response-field': false });

  const email = `${unique('botcheck')}@example.test`;
  const mails = await mailCount(email);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('We could not check this browser. Try again.');
  const resets = () => page.evaluate(() => (window as unknown as { botCheckStub: { resets: number } }).botCheckStub.resets);
  expect(await resets()).toBe(1);
  // Back to this page out of the browser's cache (after a Continue that went on) takes a new token too.
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect.poll(resets).toBe(2);

  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await landed(page, /\/auth\/check/);
  await page.locator('input[name="code"]').fill(await mailedCode(email, mails));
  await checkSubmit(page).click();
  await landed(page, /\/auth\/finish/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Finish your account');
  await context.close();
});

test('reCAPTCHA v2: Continue before the box is ticked asks for the tick and frees the form; ticked, it goes on', async ({
  browser,
  baseURL,
}) => {
  seedBotCheck('recaptcha-v2');
  const context = await offline(browser, baseURL ?? '', { tokens: [] });
  const page = await context.newPage();
  await gotoHydrated(page, '/auth/sign-up');
  await expect
    .poll(() => page.evaluate(() => Boolean((window as { botCheckStub?: { options: unknown } }).botCheckStub?.options)))
    .toBe(true);
  await page.getByLabel('Email').fill(`${unique('botcheck')}@example.test`);
  const proceed = page.getByRole('button', { name: 'Continue', exact: true });
  await proceed.click();
  await expect(page.getByRole('alert')).toHaveText('Tick the box below first.');
  await expect(page.locator('form[action="/auth/sign-up"]')).toHaveAttribute('aria-busy', 'false');
  // The test secret passes any token, without a call to Google.
  await page.evaluate(() =>
    (window as unknown as { botCheckStub: { options: { callback(token: string): void } } }).botCheckStub.options.callback('ticked'),
  );
  await proceed.click();
  await landed(page, /\/auth\/check/);
  await context.close();
  seedBotCheck('reset');
});

test('without JavaScript, the email form gives way to a notice while a check is on', async ({ browser, baseURL }) => {
  seedBotCheck('turnstile');
  const context = await offline(browser, baseURL ?? '', { tokens: [DUMMY_TOKEN], scripts: false });
  const page = await context.newPage();
  await page.goto('/auth/sign-up');
  const main = page.getByRole('main');
  await expect(main.getByRole('status')).toHaveText(
    'Signing up with an email address needs JavaScript turned on. Turn it on, then reload this page.',
  );
  await expect(main.locator('input[name="email"]')).toBeHidden();
  await expect(main.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await context.close();

  // With no check, the form is back.
  seedBotCheck('reset');
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const without = await plain.newPage();
  await without.goto(`${baseURL ?? ''}/auth/sign-up`);
  await expect(without.getByRole('main').locator('input[name="email"]')).toBeVisible();
  await plain.close();
});

test('a check that is on but cannot run: sign-up offers no email form, and the admin pages say it is not working', async ({
  browser,
  baseURL,
}) => {
  seedBotCheck('broken');
  const context = await offline(browser, baseURL ?? '', { tokens: [DUMMY_TOKEN] });
  const page = await context.newPage();
  await gotoHydrated(page, '/auth/sign-up');
  const main = page.getByRole('main');
  await expect(main.getByRole('status')).toHaveText('Signing up with an email address is not available right now. Try again later.');
  await expect(main.locator('input[name="email"]')).toHaveCount(0);
  await context.close();

  const adminPage = await (await browser.newContext()).newPage();
  await signInAdmin(adminPage, admin);
  await gotoHydrated(adminPage, '/admin/sign-in');
  await expect(botCheckRows(adminPage).getByRole('listitem')).toContainText('Not working');
  await gotoHydrated(adminPage, '/admin/sign-in/bot-check');
  await expect(adminPage.getByText('The check is on but cannot run')).toBeVisible();
  await adminPage.context().close();
  seedBotCheck('reset');
});
