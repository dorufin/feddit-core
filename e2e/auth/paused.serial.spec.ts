import { expect, test, type Page } from '@playwright/test';
import { closePools } from '../../packages/core/src/db/pools.ts';
import { readSetting } from '../../packages/core/src/settings/read.ts';
import { seedSetting } from '../../packages/core/src/testing/seed-a.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// Sign-up while registration is off: /auth/sign-up says so up front, in place of the invite form, with the
// ways on. It saves registration.enabled, which every sign-up spec reads, so it is a serial spec and puts the
// switch back after.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database to set registration.enabled (DATABASE_URL)');
test.describe.configure({ mode: 'serial' });

let saved: boolean | undefined;
test.beforeAll(async () => {
  saved = await readSetting('registration.enabled');
});
test.afterAll(async () => {
  if (saved !== undefined) await seedSetting('registration.enabled', saved);
  await closePools();
});

const main = (page: Page) => page.getByRole('main');

test('registration off: the paused message and the ways on, no form, with scripts on and off; a post is still refused', async ({
  page,
  browser,
  request,
}) => {
  await seedSetting('registration.enabled', false);
  await gotoHydrated(page, '/auth/sign-up?invite=PB-2222-2222');
  await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Create your account');
  await expect(main(page).getByRole('status')).toHaveText('Sign-up is paused for now. Try again later.');
  await expect(main(page).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/auth/sign-in');
  await expect(main(page).getByRole('link', { name: 'Back to the feeds' })).toHaveAttribute('href', '/');
  await expect(main(page).locator('form')).toHaveCount(0);
  await expect(main(page).locator('input')).toHaveCount(0);

  // The server renders it: no script needed.
  const context = await browser.newContext({ javaScriptEnabled: false, locale: 'de-DE', extraHTTPHeaders: { 'Accept-Language': 'de-DE' } });
  const plain = await context.newPage();
  await plain.goto('/auth/sign-up');
  await expect(main(plain).getByRole('status')).toHaveText('Die Registrierung ist gerade pausiert. Versuch es später noch einmal.');
  await expect(main(plain).getByRole('link', { name: 'Zurück zu den Feeds' })).toBeVisible();
  await expect(main(plain).locator('input')).toHaveCount(0);
  await context.close();

  // A form opened before the switch went off is still refused when it is sent.
  const sent = await request.post('/auth/sign-up', {
    headers: { accept: 'application/json' },
    form: {
      invite: 'PB-2222-2222',
      username: 'paused_visitor',
      email: 'paused_visitor@example.test',
      password: 'a long enough password',
      day: '1',
      month: '1',
      year: '1990',
      terms: 'on',
    },
  });
  expect(await sent.json()).toEqual({ error: 'site.disabled' });
});

test('registration on: the invite form, as before', async ({ page }) => {
  await seedSetting('registration.enabled', true);
  await gotoHydrated(page, '/auth/sign-up');
  await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Create your account');
  await expect(main(page).getByRole('form', { name: 'Create your account' })).toBeVisible();
  await expect(main(page).getByRole('textbox', { name: 'Invite code' })).toBeVisible();
  await expect(main(page).getByText('Sign-up is paused for now.')).toHaveCount(0);
});
