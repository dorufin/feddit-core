import { expect, test, type Locator, type Page } from '@playwright/test';
import { findActorByHandle } from '../../packages/core/src/bans/read.ts';
import { closePools } from '../../packages/core/src/db/pools.ts';
import { writer } from '../../packages/core/src/db/write.ts';
import { signupQuestions } from '../../packages/core/src/signup-questions/tables.ts';
import { REGISTRATION_CAP_KEY } from '../../packages/core/src/registration/settings.ts';
import { seedInvite, seedSetting } from '../../packages/core/src/testing/seed-a.ts';
import { landed, unique } from '../auth/support.ts';
import { toFinish } from '../auth/sign-up-support.ts';
import { withoutScripts } from '../admin-safety/support.ts';
import { seedWorld, signedInAdmin, type World } from '../modlog/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// Sign-up questions: an admin sets them up on Registration and invites, Finish your account asks them
// (Where? only for Somewhere else, always there without scripts), and the answers page counts them with
// no names. Serial: the questions are site-wide, so every other sign-up would meet them; they are
// removed before and after.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ mode: 'serial', timeout: 90_000 });

let world: World;
let invite: string;
const where = unique('podcast');
const topic = unique('kites');

test.beforeAll(async () => {
  world = seedWorld();
  // Two tests here create an account, and a fresh lane database still has the default cap of 25, which the
  // other specs' accounts fill: lift it, as the e2e admin's seed does (seed-a.ts).
  await seedSetting(REGISTRATION_CAP_KEY, 100_000);
  await writer().delete(signupQuestions);
  const admin = await findActorByHandle(world.admin.name, ['Person']);
  invite = (await seedInvite(admin!.id, { maxUses: 5 })).code;
});
test.afterAll(async () => {
  await writer().delete(signupQuestions);
  await closePools();
});

/** A Mux switch or radio by its label: Mux draws over a hidden native input, so its label takes the click. */
const flip = (control: Locator) => control.locator('xpath=ancestor::label[1]').click();
const section = (page: Page) => page.getByRole('region', { name: 'Sign-up questions' });

test('an admin adds the starter question and a text question, makes the first required, and reorders them', async ({ page }) => {
  await signedInAdmin(page, world);
  await gotoHydrated(page, '/admin/registration');
  await expect(section(page).getByText('No questions. Sign-up asks nothing extra.')).toBeVisible();
  await section(page).getByRole('link', { name: 'Add this question' }).click();
  await landed(page, /\/admin\/registration\/questions\/new\?starter=/);
  await expect(page.getByLabel('Question', { exact: true })).toHaveValue(/^How did you find .+\?$/);
  await expect(page.getByLabel('Option 6', { exact: true })).toHaveValue('News or a blog');
  await flip(page.getByRole('switch', { name: 'Required' }));
  await page.getByRole('button', { name: 'Save' }).click();
  await landed(page, /\/admin\/registration#questions-title$/);

  await section(page).getByRole('link', { name: 'Add question' }).click();
  await landed(page, /\/admin\/registration\/questions\/new$/);
  await page.getByLabel('Question', { exact: true }).fill('What do you want to talk about here?');
  await flip(page.getByRole('radio', { name: /^Short text/ }));
  await page.getByRole('button', { name: 'Save' }).click();
  await landed(page, /\/admin\/registration#questions-title$/);

  const rows = section(page).getByRole('list', { name: 'Sign-up questions' }).getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Required');
  await section(page).getByRole('button', { name: 'Move up: What do you want to talk about here?' }).click();
  await landed(page, /\/admin\/registration#questions-title$/);
  await expect(rows.first()).toContainText('What do you want to talk about here?');
});

test('a refused move is said, and goes with the next one that works, which says the place and leaves a new invite’s code', async ({
  page,
}) => {
  await signedInAdmin(page, world);
  await gotoHydrated(page, '/admin/registration');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  const code = page.getByTestId('invite-code');
  await expect(code).toBeVisible();
  await page.locator('html[data-hydrated="1"]').waitFor({ state: 'attached' });
  const shown = await code.textContent();
  const rows = section(page).getByRole('list', { name: 'Sign-up questions' }).getByRole('listitem');
  const down = section(page).getByRole('button', { name: 'Move down: What do you want to talk about here?' });
  await page.route('**/admin/registration', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()));
  await down.click();
  const alert = section(page).getByRole('alert');
  await expect(alert).toBeVisible();
  await expect(rows.first()).toContainText('What do you want to talk about here?');
  await page.unroute('**/admin/registration');

  await down.click();
  await expect(rows.last()).toContainText('What do you want to talk about here?');
  await expect(alert).toHaveCount(0);
  await expect(section(page).getByRole('status')).toHaveText('What do you want to talk about here?, position 2 of 2');
  // Last now, so its Move down is off: focus is on the other.
  const up = section(page).getByRole('button', { name: 'Move up: What do you want to talk about here?' });
  await expect(up).toBeFocused();
  await expect(code).toHaveText(shown ?? '');

  // A refusal left in the address, as a form posted without scripts leaves it, goes too.
  await gotoHydrated(page, '/admin/registration?error=generic');
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(1);
  await up.click();
  await expect(rows.first()).toContainText('What do you want to talk about here?');
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  await expect(page).toHaveURL('/admin/registration');
  await expect(down).toBeFocused();
});

test('Finish your account asks them, Where? only for Somewhere else, and the answers page counts them without names', async ({
  page,
  browser,
}) => {
  const fresh = await (await browser.newContext()).newPage();
  await toFinish(fresh, `${unique('q')}@example.test`, { invite });
  const found = fresh.getByLabel(/^How did you find .+\?$/);
  await expect(found).toBeVisible();
  await expect(fresh.getByLabel('Where?')).toHaveCount(0);
  await found.selectOption({ label: 'Somewhere else' });
  await fresh.getByLabel('Where?').fill(where);
  await fresh.getByLabel('What do you want to talk about here? (optional)').fill(topic);
  await fresh.getByLabel('Username').fill(unique('q'));
  await fresh.getByLabel('Day').fill('14');
  await fresh.getByLabel('Month').selectOption({ label: 'March' });
  await fresh.getByLabel('Year').fill('1994');
  const terms = fresh.getByRole('checkbox', { name: /^I agree to the Terms/ });
  await terms.focus();
  await fresh.keyboard.press('Space');
  await fresh.getByRole('button', { name: 'Create account' }).click();
  await landed(fresh, '/');

  await signedInAdmin(page, world);
  await gotoHydrated(page, '/admin/registration/answers');
  await expect(page.getByText(where)).toBeVisible();
  await expect(page.getByText(topic)).toBeVisible();

  // Answered, the text question keeps its kind: shown fixed, and an unchanged save still goes through.
  await gotoHydrated(page, '/admin/registration');
  await section(page).getByRole('link', { name: 'Edit: What do you want to talk about here?' }).click();
  await landed(page, /\/admin\/registration\/questions\/[0-9a-f-]+$/);
  await expect(page.getByRole('radiogroup', { name: 'Answer' }).getByRole('radio', { name: /^Short text/ })).toBeDisabled();
  await expect(page.getByText('Fixed: this question has answers.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await landed(page, /\/admin\/registration#questions-title$/);
});

test('without scripts the Where? box is always there, and a refusal shows the questions left empty and keeps no answer in the address', async ({
  page,
  browser,
}) => {
  const plain = await withoutScripts(page, browser);
  await toFinish(plain, `${unique('q')}@example.test`, { invite, scripts: false });
  await expect(plain.getByLabel('If you chose Somewhere else: where?')).toBeVisible();
  // A required choice left empty (its required attribute taken off, as an old browser would ignore it), the optional text answered.
  await plain.getByLabel(/^How did you find .+\?$/).evaluate((select) => select.removeAttribute('required'));
  await plain.getByLabel('What do you want to talk about here? (optional)').fill(topic);
  await plain.getByLabel('Username').fill(unique('q'));
  await plain.getByLabel('Day').fill('14');
  await plain.getByLabel('Month').selectOption({ label: 'March' });
  await plain.getByLabel('Year').fill('1994');
  await plain.getByRole('checkbox', { name: /^I agree to the Terms/ }).focus();
  await plain.keyboard.press('Space');
  await plain.getByRole('button', { name: 'Create account' }).click();
  await plain.waitForURL(/error=signup\.answer_required/);
  expect(plain.url()).not.toContain(topic);
  await expect(plain.getByRole('alert').filter({ hasText: 'Answer the required questions.' })).toBeVisible();
  await expect(plain.getByText('Choose an answer.')).toBeVisible();
  await expect(plain.getByLabel('What do you want to talk about here? (optional)')).toHaveValue('');
  expect(new URL(plain.url()).searchParams.has('answers')).toBe(false);
});

test('a question required after Finish loaded shows up with the refusal, and what was typed stays', async ({ browser }) => {
  const fresh = await (await browser.newContext()).newPage();
  await toFinish(fresh, `${unique('q')}@example.test`, { invite });
  const name = unique('q');
  const found = fresh.getByLabel(/^How did you find .+\?$/);
  await found.selectOption({ label: 'A friend' });
  await fresh.getByLabel('Username').fill(name);
  await fresh.getByLabel('Day').fill('14');
  await fresh.getByLabel('Month').selectOption({ label: 'March' });
  await fresh.getByLabel('Year').fill('1994');
  await fresh.getByRole('checkbox', { name: /^I agree to the Terms/ }).focus();
  await fresh.keyboard.press('Space');
  // An admin adds a required question while the form is open (last in this file: afterAll removes it).
  await writer()
    .insert(signupQuestions)
    .values({ position: 99, text: 'Which communities brought you here?', kind: 'text', required: true });
  await fresh.getByRole('button', { name: 'Create account' }).click();
  await expect(fresh.getByRole('alert').filter({ hasText: 'Answer the required questions.' })).toBeVisible();
  const asked = fresh.getByLabel('Which communities brought you here?');
  await expect(asked).toBeVisible();
  await expect(fresh.getByText('Answer this question.')).toBeVisible();
  await expect(fresh.getByLabel('Username')).toHaveValue(name);
  await expect(found).not.toHaveValue('');
  await asked.fill(topic);
  await fresh.getByRole('button', { name: 'Create account' }).click();
  await landed(fresh, '/');
});
