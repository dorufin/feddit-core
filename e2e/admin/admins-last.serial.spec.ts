import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { freshTotp, landed, signIn } from '../auth/support.ts';
import { gotoHydrated } from '../support/route-marker.ts';

// The last usable admin cannot step down: the tab offers no Step down and says why, and a post made
// anyway is refused. The lane database holds every other spec's admins, so this spec makes them
// members for its run and gives them back after: it is serial, so no other spec runs meanwhile.
test.skip(Boolean(process.env.BASE_URL), 'needs the lane database for its seed (DATABASE_URL)');
test.describe.configure({ timeout: 120_000 });

const root = join(import.meta.dirname, '../..');
const seed = (...args: string[]) =>
  JSON.parse(execFileSync('node', ['packages/core/src/testing/seed-admins.ts', ...args], { cwd: root, encoding: 'utf8' }));

type Person = { name: string; actorId: string; totpSecret?: string };
let world: { password: string; admin: Person };
let demoted: string[] = [];
test.beforeAll(() => {
  world = seed('e2e');
  demoted = seed('solo', world.admin.name);
});
test.afterAll(() => {
  seed('restore', JSON.stringify(demoted));
});

test('the only admin is told to make another before stepping down, and a step-down post is refused', async ({ page }) => {
  await gotoHydrated(page, '/auth/sign-in');
  await signIn(page, `@${world.admin.name}`, world.password);
  await landed(page, /\/auth\/two-factor/);
  await page.getByRole('textbox', { name: 'Code', exact: true }).fill(await freshTotp(world.admin.totpSecret!));
  await page.getByRole('button', { name: 'Verify' }).click();
  await landed(page, '/');

  await gotoHydrated(page, '/admin/admins');
  const mine = page
    .getByRole('list', { name: 'Admins' })
    .getByRole('listitem')
    .filter({ hasText: `@${world.admin.name}` });
  await expect(mine).toContainText('Only admin');
  await expect(mine).toContainText('You are the only admin. Make another admin before you can step down.');
  await expect(mine.getByRole('link', { name: 'Step down' })).toHaveCount(0);

  // Posted anyway (an old tab, a crafted form): core refuses, and the card says why.
  await gotoHydrated(page, `/admin/admins?remove=${world.admin.actorId}`);
  const card = page.getByTestId('admin-remove');
  await expect(card).toContainText('Step down as admin?');
  await card.getByRole('textbox', { name: 'Two-factor code' }).fill(await freshTotp(world.admin.totpSecret!));
  await card.getByRole('button', { name: 'Step down' }).click();
  await landed(page, /error=admin\.last/);
  await expect(page.getByTestId('admin-remove').getByRole('alert')).toHaveText(
    'There would be no admin left who can use the admin pages. Make another admin first.',
  );
  await expect(mine).toContainText('Only admin');
});
