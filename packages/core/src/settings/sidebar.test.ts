import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { mergeSidebarLayout, type SidebarLayout } from '@feddit-core/schema/sidebar';
import { desc, eq } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { db } from '../db/read.ts';
import { modlog } from '../db/tables/moderation.ts';
import { outbox } from '../db/tables/outbox.ts';
import { siteSettings } from '../db/tables/site.ts';
import { writer } from '../db/write.ts';
import { truncateAll } from '../testing/db.ts';
import { seedAccount, seedLocalInstance, seedTwoFactor } from '../testing/seed-a.ts';
import { readSettingsChecked } from './read.ts';
import { changeSidebarAs, readSidebarLayout, sidebarAdmin, sidebarKey } from './sidebar.ts';

// The sidebar layout's row and its one writer: saved as checked, refused when a rule breaks or for anyone but an
// admin with two-factor, the default restored by taking the row away, and an unreadable row read as the default.

let admin: ActingPrincipal;
let member: ActingPrincipal;
beforeEach(async () => {
  await truncateAll();
  await seedLocalInstance();
  const rosa = await seedAccount('rosa', { role: 'admin' });
  await seedTwoFactor(rosa.userId);
  admin = { kind: 'local', actorId: rosa.actorId, siteRole: 'admin' };
  const juno = await seedAccount('juno');
  member = { kind: 'local', actorId: juno.actorId, siteRole: 'user' };
});

const edited: SidebarLayout = {
  ...mergeSidebarLayout(null),
  top: [
    { kind: 'builtin', id: 'local' },
    { kind: 'builtin', id: 'home', label: 'Start', icon: 'sprout' },
    { kind: 'link', id: 'wiki', label: 'Wiki', href: 'https://wiki.example', icon: 'book-open', newTab: true, audience: 'signed-in' },
  ],
};
const lastRow = async () =>
  (
    await db()
      .select({ action: modlog.action, details: modlog.details, public: modlog.public })
      .from(modlog)
      .orderBy(desc(modlog.createdAt))
      .limit(1)
  )[0];

test('a save stores the layout and logs one private row; the same again writes nothing; restore takes the row away', async () => {
  expect(await readSidebarLayout()).toBeNull();
  expect(await changeSidebarAs(admin, edited)).toEqual({ ok: true, changed: true });
  expect(await readSidebarLayout()).toEqual(edited);
  expect(await sidebarAdmin(admin)).toEqual({ ok: true, layout: edited });
  expect(await lastRow()).toEqual({
    action: 'settings.update',
    public: false,
    details: { public: false, changes: { [sidebarKey]: { before: null, after: edited } } },
  });
  const events = await db().select({ type: outbox.type }).from(outbox).where(eq(outbox.type, 'settings.sidebar_changed'));
  expect(events).toHaveLength(1);

  expect(await changeSidebarAs(admin, structuredClone(edited))).toEqual({ ok: true, changed: false });
  expect(await changeSidebarAs(admin, null)).toEqual({ ok: true, changed: true });
  expect(await readSidebarLayout()).toBeNull();
  expect((await lastRow())?.details).toEqual({ public: false, changes: { [sidebarKey]: { before: edited, after: null } } });
  expect(await changeSidebarAs(admin, null)).toEqual({ ok: true, changed: false });
  // Outside the settings contract: the Settings page never lists it.
  expect(Object.keys((await readSettingsChecked()).values)).not.toContain(sidebarKey);
});

test('a layout that breaks a rule is refused, and only an admin with two-factor may save or read it', async () => {
  const outsider = { ...edited, top: [...edited.top, { kind: 'builtin', id: 'about' }] };
  expect(await changeSidebarAs(admin, outsider)).toEqual({ ok: false, reason: 'settings.invalid' });
  expect(await changeSidebarAs(admin, { v: 1 })).toEqual({ ok: false, reason: 'settings.invalid' });
  // A member hears only that they may not, whatever they send.
  expect(await changeSidebarAs(member, outsider)).toEqual({ ok: false, reason: 'auth.admin_required' });
  expect(await changeSidebarAs(member, null)).toEqual({ ok: false, reason: 'auth.admin_required' });
  expect(await sidebarAdmin(member)).toEqual({ ok: false, reason: 'auth.admin_required' });
  const noCode = await seedAccount('noor', { role: 'admin' });
  expect(await changeSidebarAs({ kind: 'local', actorId: noCode.actorId, siteRole: 'admin' }, edited)).toEqual({
    ok: false,
    reason: 'admin.two_factor_required',
  });
  expect(await readSidebarLayout()).toBeNull();
});

test('a row that no longer reads as a layout is the default sidebar', async () => {
  await writer()
    .insert(siteSettings)
    .values({ key: sidebarKey, value: { v: 9, rows: [] } });
  expect(await readSidebarLayout()).toBeNull();
});
