import { expect, test } from '@playwright/test';
import { findActorByHandle } from '../../packages/core/src/bans/read.ts';
import { closePools } from '../../packages/core/src/db/pools.ts';
import { inviteUses } from '../../packages/core/src/db/tables/site.ts';
import { writer } from '../../packages/core/src/db/write.ts';
import { seedInvite } from '../../packages/core/src/testing/seed-a.ts';
import { seedWorld, signedInAdmin, type World } from '../modlog/support.ts';
import { tick, withoutScripts } from '../admin-safety/support.ts';
import { expectAccessible, unique } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// Who used an invite is one disclosure away in the invites table. Without scripts the
// disclosure is a link to the page with that list rendered open. An admin makes an account for someone
// in a dialog on the same tab, or without scripts on the page its button leads to.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ timeout: 90_000 });

let world: World;
let invite: string;
let label: string;
test.beforeAll(async () => {
  world = seedWorld();
  const id = async (name: string) => (await findActorByHandle(name, ['Person']))!.id;
  label = `used ${world.suffix}`;
  invite = (await seedInvite(await id(world.admin.name), { maxUses: 3, useCount: 2, label })).id;
  for (const name of [world.bystander.name, world.author.name])
    await writer()
      .insert(inviteUses)
      .values({ inviteId: invite, actorId: await id(name) });
});
test.afterAll(async () => {
  await closePools();
});

test('the people who used an invite open in place, and without scripts through a link', async ({ page, browser }) => {
  await signedInAdmin(page, world);
  await gotoHydrated(page, '/admin/registration');
  const row = page.getByRole('list', { name: 'Invites' }).getByRole('listitem').filter({ hasText: label });
  await expect(row.getByText(`@${world.bystander.name}`)).toBeHidden();
  await row.getByRole('button', { name: 'Used by 2 people' }).click();
  await expect(row.getByText(`@${world.bystander.name}`)).toBeVisible();
  await expect(row.getByText(`@${world.author.name}`)).toBeVisible();

  const plain = await withoutScripts(page, browser);
  await plain.goto('/admin/registration');
  const closed = plain.getByRole('list', { name: 'Invites' }).getByRole('listitem').filter({ hasText: label });
  await expect(closed.getByText(`@${world.bystander.name}`)).toBeHidden();
  const open = closed.getByRole('link', { name: 'Used by 2 people' });
  await expect(open).toHaveAttribute('href', `/admin/registration?usedBy=${invite}#used-by-${invite}`);
  await open.click();
  await expect(plain).toHaveURL(new RegExp(`usedBy=${invite}`));
  const shown = plain.getByRole('list', { name: 'Invites' }).getByRole('listitem').filter({ hasText: label });
  await expect(shown.getByText(`@${world.bystander.name}`)).toBeVisible();
  await expect(shown.getByText(`@${world.author.name}`)).toBeVisible();
  // Rendered open, its label is plain text: no link or button of that name in the row.
  await expect(shown.getByRole('link', { name: 'Used by 2 people' })).toHaveCount(0);
  await expect(shown.getByRole('button', { name: 'Used by 2 people' })).toBeHidden();
});

const next = /^They sign in at \S+ with the email you entered\. The site hasn't written to them\.$/;
/** The message to send on: the site, the name, where to sign in and the address. */
const message = (name: string, email: string) =>
  new RegExp(
    `^You have an account at (\\S+)\\. Your username is ${name}\\. Sign in at https?://\\1/auth/sign-in with ${email} and we'll email you a code\\.$`,
  );

test('an admin makes an account in the dialog by keyboard: a refusal on its field, then the message to copy', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signedInAdmin(page, world);
  await gotoHydrated(page, '/admin/registration');
  await expect(page.getByRole('heading', { level: 1, name: 'Registration and invites' })).toBeVisible();
  await expectAccessible(page);
  const opener = page.getByRole('main').getByRole('link', { name: 'Create account' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Create account' });
  const username = dialog.getByLabel('Username');
  const email = dialog.getByLabel('Email');
  await expect(username).toBeFocused();

  const name = unique('made');
  const address = `${name}@example.test`;
  await page.keyboard.type(world.author.name);
  await page.keyboard.press('Tab');
  await page.keyboard.type(address);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await expect(username).toHaveAccessibleDescription(/This username is taken\./);
  await expect(username).toBeFocused();
  await expect(username).toHaveValue(world.author.name);
  await expect(email).toHaveValue(address);
  await expect(dialog.getByRole('checkbox')).toBeChecked();
  await expectAccessible(page);

  await username.fill(name);
  await expect(username).toBeFocused();
  await page.keyboard.press('Enter');
  const made = page.getByRole('dialog', { name: new RegExp(`^Created @${name}@`) });
  await expect(made.getByText(next)).toBeVisible();
  await expect(made).not.toContainText(address);
  await expect(made.getByRole('button', { name: 'Copy message' })).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press('Enter');
  await expect(made.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(message(name, address));
  await made.getByRole('button', { name: 'Done' }).press('Enter');
  await expect(made).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(new URL(page.url()).search).toBe('');
  expect(await findActorByHandle(name, ['Person'])).toBeTruthy();
});

test('without scripts the button leads to the form as a page, which keeps what was typed and shows the result once', async ({
  page,
  browser,
}) => {
  await signedInAdmin(page, world);
  const plain = await withoutScripts(page, browser);
  await plain.goto('/admin/registration');
  await plain.getByRole('main').getByRole('link', { name: 'Create account' }).click();
  await expect(plain.getByRole('heading', { level: 1, name: 'Create account' })).toBeVisible();
  const name = unique('plain');
  const address = `${name}@example.test`;
  await plain.getByLabel('Username').fill(name);
  await plain.getByLabel('Email').fill(address);
  await plain.getByRole('button', { name: 'Create account' }).click();
  const box = plain.getByRole('checkbox', { name: 'They are 16 or older' });
  await expect(plain.getByText('Confirm that they are 16 or older.')).toBeVisible();
  await expect(plain.getByLabel('Username')).toHaveValue(name);
  await expect(plain.getByLabel('Email')).toHaveValue(address);
  expect(new URL(plain.url()).search).toBe('');

  await tick(box, true);
  await plain.getByRole('button', { name: 'Create account' }).click();
  await expect(plain.getByRole('status').filter({ hasText: `Created @${name}@` })).toBeVisible();
  await expect(plain.getByText(next)).toBeVisible();
  await expect(plain.getByText(message(name, address))).toBeVisible();
  await expect(plain.getByRole('button', { name: 'Copy message' })).toBeHidden();
  expect(new URL(plain.url()).search).toBe('');
  // Shown once: a reload is the empty form.
  await plain.goto('/admin/registration/create-account');
  await expect(plain.getByLabel('Username')).toHaveValue('');
  await expect(plain.getByText(address)).toHaveCount(0);

  // The page itself, with scripts on, for axe.
  await gotoHydrated(page, '/admin/registration/create-account');
  await expectAccessible(page);
});
