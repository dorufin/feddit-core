import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { customPageMaxBytes, customPagesMax } from '@feddit-core/schema/custom-pages';
import { asc, eq } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { db } from '../db/read.ts';
import { authUser } from '../db/tables/auth.ts';
import { modlog } from '../db/tables/moderation.ts';
import { writer } from '../db/write.ts';
import { readModlogPage } from '../modlog/page.ts';
import { truncateAll } from '../testing/db.ts';
import { seedAccount, seedLocalInstance, seedTwoFactor } from '../testing/seed-a.ts';
import { grantFor, outboxEvents, writeCounts } from '../testing/seed-az.ts';
import { Refused } from '../tx/refused.ts';
import { addressProblem } from './address.ts';
import { customPageAt, customPageDocument, listCustomPages, publishedCustomPages, readCustomPage } from './read.ts';
import { customPageRevisions, customPages } from './tables.ts';
import {
  deleteCustomPageAs,
  publishCustomPage,
  publishCustomPageAs,
  saveCustomPageAs,
  unpublishCustomPageAs,
  type CustomPageDraft,
} from './write.ts';

let admin: ActingPrincipal;
let adminUser: string;
let member: ActingPrincipal;
beforeEach(async () => {
  await truncateAll();
  await seedLocalInstance();
  const rosa = await seedAccount('rosa', { role: 'admin' });
  await seedTwoFactor(rosa.userId);
  adminUser = rosa.userId;
  admin = { kind: 'local', actorId: rosa.actorId, siteRole: 'admin' };
  const juno = await seedAccount('juno');
  member = { kind: 'local', actorId: juno.actorId, siteRole: 'user' };
});

const events: CustomPageDraft = { title: 'Events', address: 'events', shown: 'inside', code: '<h1>Winter</h1>\n' };
const ok = <T extends object>(result: ({ ok: true } & T) | { ok: false; reason: string }): T => {
  if (!result.ok) throw new Error(`refused: ${result.reason}`);
  return result;
};
const make = async (draft: Partial<CustomPageDraft> = {}) => ok(await saveCustomPageAs(admin, null, { ...events, ...draft }));
const publish = async ({ id, version }: { id: string; version: number }) => ok(await publishCustomPageAs(admin, id, version));
const log = () =>
  db().select({ action: modlog.action, public: modlog.public, details: modlog.details }).from(modlog).orderBy(asc(modlog.createdAt));
const refused = (reason: string) => ({ ok: false, reason });

test('a draft is nobody else’s business until it is published; title, address, form and code then go live together', async () => {
  const page = await make({ code: '<h1>Winter</h1>\r\n' });
  expect(ok(await readCustomPage(admin, page.id)).page).toMatchObject({ ...events, status: 'draft', version: 1, published: null });
  expect([await customPageAt('events'), await customPageDocument(page.id), await publishedCustomPages(), await log()]).toEqual([
    null,
    null,
    [],
    [],
  ]);

  const { revisionId } = await publish(page);
  expect(await customPageDocument(page.id)).toEqual({ id: page.id, ...events });
  expect(await publishedCustomPages()).toEqual([{ id: page.id, title: 'Events', address: 'events' }]);

  const later: CustomPageDraft = { title: 'What’s on', address: 'whats-on', shown: 'full', code: '<h1>Spring</h1>' };
  const saved = ok(await saveCustomPageAs(admin, page, later));
  expect(saved.version).toBe(2);
  expect(ok(await listCustomPages(admin)).pages).toMatchObject([
    { title: 'What’s on', status: 'changed', published: { title: 'Events', address: 'events', by: 'rosa' } },
  ]);
  expect(await customPageAt('events')).toMatchObject({ title: 'Events', shown: 'inside' });
  expect(await customPageAt('whats-on')).toBeNull();

  const second = await publish(saved);
  expect(await customPageAt('events')).toBeNull();
  expect(await customPageDocument(page.id)).toEqual({ id: page.id, ...later });
  // The same again writes nothing.
  const before = await writeCounts();
  expect(await publish(saved)).toMatchObject(second);
  expect(ok(await saveCustomPageAs(admin, saved, later))).toMatchObject({ version: 2 });
  expect(await writeCounts()).toEqual(before);

  const named = { id: page.id, title: 'What’s on', address: 'whats-on' };
  expect(await log()).toEqual([
    {
      action: 'custom_page.publish',
      public: true,
      details: { customPage: { id: page.id, title: 'Events', address: 'events', before: null, after: revisionId } },
    },
    { action: 'custom_page.publish', public: true, details: { customPage: { ...named, before: revisionId, after: second.revisionId } } },
  ]);
  expect((await readModlogPage({ actions: ['custom_page.*'] }, { viewer: null })).entries).toHaveLength(2);
  expect((await outboxEvents()).map((event) => (event as { change?: string }).change)).toEqual([
    'saved',
    'published',
    'saved',
    'published',
  ]);
});

test('unpublishing and deleting take the page off the site; what was published is kept', async () => {
  const page = await make();
  expect(await unpublishCustomPageAs(admin, page.id)).toEqual(refused('custom_page.not_published'));
  await publish(page);
  ok(await unpublishCustomPageAs(admin, page.id));
  expect([await customPageAt('events'), await customPageDocument(page.id)]).toEqual([null, null]);
  expect(ok(await readCustomPage(admin, page.id)).page).toMatchObject({ status: 'draft', code: events.code });

  await publish(page);
  ok(await deleteCustomPageAs(admin, page.id));
  expect([await customPageAt('events'), await customPageDocument(page.id)]).toEqual([null, null]);
  expect(await readCustomPage(admin, page.id)).toEqual(refused('target.not_found'));
  expect(await db().select({ code: customPageRevisions.code }).from(customPageRevisions)).toEqual([
    { code: events.code },
    { code: events.code },
  ]);
  // A draft nobody saw goes without a public word.
  ok(await deleteCustomPageAs(admin, (await make({ title: 'Secret', address: 'secret' })).id));
  expect((await log()).map((row) => [row.action, row.public])).toEqual([
    ['custom_page.publish', true],
    ['custom_page.unpublish', true],
    ['custom_page.publish', true],
    ['custom_page.delete', true],
    ['custom_page.delete', false],
  ]);
});

test('an address is one page’s, live or in a draft, and never one the site uses or keeps', async () => {
  const page = await make();
  await publish(page);
  ok(await saveCustomPageAs(admin, page, { ...events, address: 'winter' }));
  for (const address of ['events', 'winter'])
    expect(await saveCustomPageAs(admin, null, { ...events, address }), address).toEqual(refused('custom_page.address_taken'));
  // Its own live address is free to it.
  ok(await saveCustomPageAs(admin, { id: page.id, version: 2 }, events));

  for (const address of ['admin', 'c', 'terms', 'inbox', 'custom-pages', 'search'])
    expect(await saveCustomPageAs(admin, null, { ...events, address }), address).toEqual(refused('custom_page.address_reserved'));
  for (const address of ['', 'Events', 'a--b', '-a', 'a-', 'a_b', 'a/b', 'ä', 'a'.repeat(65)])
    expect(await saveCustomPageAs(admin, null, { ...events, address }), address).toEqual(refused('custom_page.address_invalid'));
  for (const address of ['a\u0000b', 'Winter', '', '../winter']) expect(await customPageAt(address), JSON.stringify(address)).toBeNull();
  expect(await customPageDocument('a\u0000b')).toBeNull();
  expect(addressProblem('about')).toEqual({ kind: 'built-in', slug: 'about' });
  expect(addressProblem('a'.repeat(64))).toBeNull();
});

test('the limits: title, code in bytes, text the database can hold, and 100 pages', async () => {
  const page = await make({ code: 'é'.repeat(customPageMaxBytes / 2) });
  const bad: [Partial<CustomPageDraft>, string][] = [
    [{ code: `${'é'.repeat(customPageMaxBytes / 2)}x` }, 'custom_page.too_large'],
    [{ title: '  ' }, 'custom_page.invalid'],
    [{ title: 'x'.repeat(121) }, 'custom_page.invalid'],
    [{ title: 'a\u0000' }, 'custom_page.invalid'],
    [{ code: 'a\u0000' }, 'custom_page.invalid'],
  ];
  for (const [change, reason] of bad) expect(await saveCustomPageAs(admin, page, { ...events, ...change })).toEqual(refused(reason));
  await writer()
    .insert(customPages)
    .values(Array.from({ length: customPagesMax - 1 }, (_, n) => ({ ...events, address: `page-${n}`, updatedBy: admin.actorId })));
  expect(await saveCustomPageAs(admin, null, { ...events, address: 'one-more' })).toEqual(refused('custom_page.limit'));
  ok(await saveCustomPageAs(admin, page, events));
});

test('of two admins who save from the same version, the second is told and nothing of the first is lost', async () => {
  const page = await make();
  const answers = await Promise.all(['one', 'two'].map((code) => saveCustomPageAs(admin, page, { ...events, code })));
  expect(answers.map((answer) => (answer.ok ? 'saved' : answer.reason)).sort()).toEqual(['custom_page.changed', 'saved']);
  expect(ok(await readCustomPage(admin, page.id)).page).toMatchObject({ version: 2, code: answers[0]!.ok ? 'one' : 'two' });
  // Nor is what the first saved published by an admin who has not seen it.
  expect(await publishCustomPageAs(admin, page.id, 1)).toEqual(refused('custom_page.changed'));
  // Two new pages at one address: the second is refused, not an error.
  const both = await Promise.all([1, 2].map(() => saveCustomPageAs(admin, null, { ...events, address: 'fresh' })));
  expect(both.map((answer) => (answer.ok ? 'saved' : answer.reason)).sort()).toEqual(['custom_page.address_taken', 'saved']);
});

test('only an admin with two-factor on reads or changes them, checked again as it is written', async () => {
  const page = await make();
  const no = refused('auth.admin_required');
  for (const answer of [
    await saveCustomPageAs(member, null, events),
    await saveCustomPageAs(member, page, events),
    await publishCustomPageAs(member, page.id, 1),
    await unpublishCustomPageAs(member, page.id),
    await deleteCustomPageAs(member, page.id),
    await listCustomPages(member),
    await readCustomPage(member, page.id),
  ])
    expect(answer).toEqual(no);
  expect(await listCustomPages(null)).toEqual(refused('auth.required'));
  expect(await saveCustomPageAs({ kind: 'anonymous' }, null, events)).toEqual(refused('auth.required'));
  for (const id of ['nope', '019a0000-0000-7000-8000-0000000000aa']) {
    expect(await publishCustomPageAs(admin, id, 1)).toEqual(refused('target.not_found'));
    expect(await saveCustomPageAs(admin, { id, version: 1 }, events)).toEqual(refused('target.not_found'));
    expect(await customPageDocument(id)).toBeNull();
  }

  const grant = await grantFor('custom_page.publish', admin, { id: page.id });
  await writer().update(authUser).set({ twoFactorEnabled: false }).where(eq(authUser.id, adminUser));
  const before = await writeCounts();
  await expect(publishCustomPage(grant, { version: 1 })).rejects.toThrowError(Refused);
  expect(await writeCounts()).toEqual(before);
  expect(await readCustomPage(admin, page.id)).toEqual(refused('admin.two_factor_required'));
});
