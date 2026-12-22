import type { ActingPrincipal, Principal } from '@feddit-core/schema/authz';
import { and, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { authorize } from '../authz/authorize.ts';
import { db } from '../db/read.ts';
import { authUser } from '../db/tables/auth.ts';
import { siteSettings } from '../db/tables/site.ts';
import { modlog } from '../db/tables/moderation.ts';
import { writer } from '../db/write.ts';
import { updateSettingsAs } from '../settings/write.ts';
import { truncateAll } from '../testing/db.ts';
import { gate, grantFor, outboxEvents, someoneWaitsOnALock, writeCounts } from '../testing/seed-az.ts';
import { person, remote, seedCommunityWorld } from '../testing/seed-f.ts';
import { tx } from '../tx/tx.ts';
import { Refused } from '../tx/refused.ts';
import { publishPage, publishPageAs, unpublishPage, unpublishPageAs } from './publish.ts';
import { listPages, publishedPages, readDraft, readPublishedPage, unresolvedTokens } from './read.ts';
import { savePage, savePageAs, seedShippedPages } from './save.ts';
import { prepareRevision } from './prepare.ts';
import { pageRevisions, pages } from './tables.ts';

beforeEach(truncateAll);

const world = async () => {
  const w = await seedCommunityWorld();
  return { ...w, admin: person(w.people.admin.id, 'admin') };
};
const operator = {
  'operator.name': 'Test Operator',
  'operator.address': 'Main Street 1\n10115 Berlin',
  'operator.jurisdiction': 'Berlin',
  'operator.description': 'an individual resident in Germany',
  'operator.hosting': 'Example Hosting in Finland',
  'operator.archive_location': 'an offline disk in Berlin',
  'legal.privacy_law_coverage': 'Our privacy law applies.\nWe follow it.',
  'legal.online_safety_law': '[the Safety Act](https://law.test/act)',
  'legal.online_safety_regulator': '[the regulator](https://regulator.test/report)',
  'legal.age_assurance_guidance': 'the regulator says a declaration is not enough',
  'legal.age_restriction_law': '[the Age Act, s 2](https://law.test/age)',
  'contact.email': 'hello@feddit.test',
} as const;
const draft = {
  title: 'Community rules',
  bodyMd:
    'Run by {{OPERATOR_NAME}}, {{OPERATOR_DESCRIPTION}}, at {{POSTAL_ADDRESS}}, {{JURISDICTION}}. Hosted by {{HOSTING_PROVIDER_AND_LOCATION}}; ' +
    'the archive is on {{PIEFED_ARCHIVE_LOCATION}}. Write to {{CONTACT_EMAIL}}. Effective {{EFFECTIVE_DATE}}. ' +
    'Clocks: {{ONLINE_SAFETY_LAW}}; complaints: {{ONLINE_SAFETY_REGULATOR}}; {{AGE_ASSURANCE_GUIDANCE}}; age law: {{AGE_RESTRICTION_LAW}}.\n\n{{PRIVACY_LAW_COVERAGE}}',
};
const rules = { slug: 'rules', language: 'en' };

/** The admin reads' values for an admin with two-factor; a refusal fails the test. */
const value = <T extends object>(result: ({ ok: true } & T) | { ok: false; reason: string }): T => {
  if (!result.ok) throw new Error(`refused: ${result.reason}`);
  return result;
};
const draftOf = async (admin: ActingPrincipal, slug: string, language: string) => value(await readDraft(admin, slug, language)).draft;
const tokensOf = async (admin: ActingPrincipal, slug: string, language: string) =>
  value(await unresolvedTokens(admin, slug, language)).unresolved;
const pagesOf = async (admin: ActingPrincipal) => value(await listPages(admin)).pages;

async function fill(admin: Principal) {
  const result = await updateSettingsAs(admin, operator);
  if (!result.ok) throw new Error(result.reason);
}
async function saved(admin: Principal, page = rules, content = draft) {
  const result = await savePageAs(admin, page, content);
  if (!result.ok) throw new Error(result.reason);
}

describe('page policies', () => {
  test('only an admin with two-factor, for a known page: each other principal gets its exact reason', async () => {
    const { people, admin } = await world();
    await saved(admin);
    for (const action of ['page.save', 'page.publish', 'page.unpublish'] as const) {
      const table: [string, Principal, string][] = [
        ['anonymous', { kind: 'anonymous' }, 'auth.required'],
        ['a local user', person(people.user.id), 'auth.admin_required'],
        ['an admin the database has without two-factor', person(people.adminWithoutTwoFactor.id, 'admin'), 'admin.two_factor_required'],
        ['a remote actor', remote(people.remoteUser.id), 'auth.admin_required'],
      ];
      for (const [who, principal, reason] of table)
        expect(await authorize(action, principal, rules), `${action}: ${who}`).toEqual({ ok: false, reason });
      expect(await authorize(action, admin, { slug: 'nope', language: 'en' }), `${action}: unknown slug`).toEqual({
        ok: false,
        reason: 'target.not_found',
      });
      expect(await authorize(action, admin, { slug: 'rules', language: 'fr' }), `${action}: unknown language`).toEqual({
        ok: false,
        reason: 'target.not_found',
      });
    }
    expect(await authorize('page.save', admin, rules)).toMatchObject({
      ok: true,
      grant: { authority: { kind: 'site-admin', actorId: people.admin.id } },
    });
  });

  test('an admin whose two-factor went off after authorize() is refused by the recheck, for save, publish and unpublish, with nothing written', async () => {
    const { people, admin } = await world();
    await fill(admin);
    await saved(admin);
    await publishPageAs(admin, rules);
    const grants = {
      save: await grantFor('page.save', admin, rules),
      publish: await grantFor('page.publish', admin, rules),
      unpublish: await grantFor('page.unpublish', admin, rules),
    };
    await writer().update(authUser).set({ twoFactorEnabled: false }).where(eq(authUser.id, people.admin.userId!));
    const before = await writeCounts();
    const refused = new Refused('page.save', 'auth.admin_required');
    await expect(savePage(grants.save, { draft: { title: 'Changed', bodyMd: 'x' } })).rejects.toThrowError(refused);
    await expect(publishPage(grants.publish, undefined)).rejects.toThrowError(new Refused('page.publish', 'auth.admin_required'));
    await expect(unpublishPage(grants.unpublish, undefined)).rejects.toThrowError(new Refused('page.unpublish', 'auth.admin_required'));
    expect(await writeCounts()).toEqual(before);
    const [stored] = await db()
      .select({ title: pages.title })
      .from(pages)
      .where(and(eq(pages.slug, 'rules'), eq(pages.language, 'en')));
    expect(stored?.title).toBe('Community rules');
  });
});

describe('savePage', () => {
  test('a draft is saved, and refused when empty, too long or in an unknown language; nothing is logged', async () => {
    const { admin, people } = await world();
    expect(await savePageAs(admin, rules, draft)).toEqual({ ok: true, saved: true });
    expect(await savePageAs(admin, { slug: 'rules', language: 'xx' }, draft)).toEqual({ ok: false, reason: 'target.not_found' });
    expect(await draftOf(admin, 'rules', 'xx')).toBeNull();
    for (const bad of [
      { title: '', bodyMd: 'x' },
      { title: 'x'.repeat(121), bodyMd: 'x' },
      { title: 'x', bodyMd: 'y'.repeat(50_001) },
      { title: 'Rul\u0000es', bodyMd: 'x' },
      { title: 'x', bodyMd: 'a\u0000b' },
    ])
      expect(await savePageAs(admin, rules, bad)).toEqual({ ok: false, reason: 'page.invalid' });
    expect(await db().select().from(modlog)).toEqual([]);
    expect(await outboxEvents()).toEqual([
      { type: 'page.changed', v: 1, slug: 'rules', language: 'en', change: 'saved', revisionId: null, actorId: people.admin.id },
    ]);
  });

  test('saving the same text again writes nothing', async () => {
    const { admin } = await world();
    await saved(admin);
    const before = await writeCounts();
    expect(await savePageAs(admin, rules, draft)).toEqual({ ok: true, saved: false });
    expect(await writeCounts()).toEqual(before);
  });
});

describe('publishPage', () => {
  test('stores a revision with the operator details and the date filled in, points the page at it, and logs and announces it in one transaction', async () => {
    const { admin, people } = await world();
    await fill(admin);
    await saved(admin);
    const result = await publishPageAs(admin, rules);
    if (!result.ok) throw new Error(result.reason);
    const [revision] = await db().select().from(pageRevisions);
    const today = new Date().toISOString().slice(0, 10);
    expect(revision).toMatchObject({
      id: result.revisionId,
      slug: 'rules',
      language: 'en',
      title: 'Community rules',
      bodyMd:
        'Run by Test Operator, an individual resident in Germany, at Main Street 1, 10115 Berlin, Berlin. Hosted by Example Hosting in Finland; ' +
        `the archive is on an offline disk in Berlin. Write to hello@feddit.test. Effective ${today}. ` +
        'Clocks: [the Safety Act](https://law.test/act); complaints: [the regulator](https://regulator.test/report); ' +
        'the regulator says a declaration is not enough; age law: [the Age Act, s 2](https://law.test/age).\n\nOur privacy law applies.\nWe follow it.',
      publishedBy: people.admin.id,
    });
    expect(revision?.bodyMd).not.toMatch(/\{\{/);
    // The draft keeps its tokens; only the revision is filled.
    expect((await draftOf(admin, 'rules', 'en'))?.bodyMd).toBe(draft.bodyMd);
    const [row] = await db().select({ revision: pages.publishedRevision }).from(pages);
    expect(row?.revision).toBe(result.revisionId);
    const entries = await db().select().from(modlog).where(eq(modlog.action, 'page.publish'));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorId: people.admin.id,
      communityId: null,
      targetActorId: null,
      public: false,
      details: { public: false, page: { slug: 'rules', language: 'en', revision: result.revisionId } },
    });
    expect((await outboxEvents()).at(-1)).toEqual({
      type: 'page.changed',
      v: 1,
      slug: 'rules',
      language: 'en',
      change: 'published',
      revisionId: result.revisionId,
      actorId: people.admin.id,
    });
    const [same] = await db().execute<{ same: boolean }>(
      sql`select (select (tx_id::text::numeric % 4294967296)::text from outbox order by id desc limit 1) = (select xmin::text from page_revisions) as same`,
    );
    expect(same?.same).toBe(true);
  });

  test('a leftover token or an empty operator detail refuses the publish with page.unresolved_tokens and writes nothing', async () => {
    const { admin } = await world();
    await saved(admin, rules, draft);
    // The operator details are still empty.
    expect(await publishPageAs(admin, rules)).toEqual({ ok: false, reason: 'page.unresolved_tokens' });
    await fill(admin);
    await saved(admin, { slug: 'dmca', language: 'en' }, { title: 'DMCA', bodyMd: 'Agent: {{DMCA_AGENT_NAME}}. {{OPERATOR_NAME}}' });
    const counts = async () => (await writeCounts()) ?? { modlog: 0, outbox: 0 };
    const before = await counts();
    expect(await publishPageAs(admin, { slug: 'dmca', language: 'en' })).toEqual({ ok: false, reason: 'page.unresolved_tokens' });
    expect(await counts()).toEqual(before);
    await updateSettingsAs(admin, { 'contact.email': '' });
    const afterChange = await counts();
    expect(await publishPageAs(admin, rules)).toEqual({ ok: false, reason: 'page.unresolved_tokens' });
    expect(await counts()).toEqual(afterChange);
    expect(await db().select().from(pageRevisions)).toEqual([]);
    expect(await publishedPages('en')).toEqual([]);
  });

  test('a value that is or makes a token refuses the publish with page.unresolved_tokens, and writes nothing', async () => {
    const { admin } = await world();
    await updateSettingsAs(admin, { ...operator, 'operator.name': '{{CONTACT_EMAIL}}' });
    await saved(admin);
    expect(await publishPageAs(admin, rules)).toEqual({ ok: false, reason: 'page.unresolved_tokens' });
    expect(await tokensOf(admin, 'rules', 'en')).toEqual(['{{CONTACT_EMAIL}}']);
    // Half a token in a value, completed by the draft's text beside it.
    await updateSettingsAs(admin, { 'operator.name': 'Op {{DMCA' });
    await saved(admin, rules, { title: 'Rules', bodyMd: '{{OPERATOR_NAME}}_AGENT}} runs this.' });
    expect(await publishPageAs(admin, rules)).toEqual({ ok: false, reason: 'page.unresolved_tokens' });
    expect(await tokensOf(admin, 'rules', 'en')).toEqual(['{{DMCA_AGENT}}']);
    expect(await db().select().from(pageRevisions)).toEqual([]);
    expect(await publishedPages('en')).toEqual([]);
  });

  test('a draft edit leaves the live revision alone, and publishing again replaces it', async () => {
    const { admin } = await world();
    await fill(admin);
    await saved(admin);
    await publishPageAs(admin, rules);
    const live = () => readPublishedPage('rules', 'en');
    const first = await live();
    expect(first?.title).toBe('Community rules');
    await saved(admin, rules, { title: 'Rules, edited', bodyMd: 'New text for {{OPERATOR_NAME}}.' });
    expect(await live()).toEqual(first);
    expect((await pagesOf(admin)).find((row) => row.slug === 'rules' && row.language === 'en')?.status).toBe('changed');
    await publishPageAs(admin, rules);
    expect(await live()).toMatchObject({ title: 'Rules, edited', bodyMd: 'New text for Test Operator.' });
    expect(await db().select().from(pageRevisions)).toHaveLength(2);
    expect((await pagesOf(admin)).find((row) => row.slug === 'rules' && row.language === 'en')?.status).toBe('published');
  });

  test('a missing draft is target.not_found', async () => {
    const { admin } = await world();
    expect(await publishPageAs(admin, rules)).toEqual({ ok: false, reason: 'target.not_found' });
  });
});

describe('unpublishPage', () => {
  test('a draft that was never published is page.not_published; a published one goes off the site and keeps its draft and revisions', async () => {
    const { admin, people } = await world();
    await fill(admin);
    await saved(admin);
    expect(await unpublishPageAs(admin, rules)).toEqual({ ok: false, reason: 'page.not_published' });
    await publishPageAs(admin, rules);
    expect(await unpublishPageAs(admin, rules)).toEqual({ ok: true });
    expect(await readPublishedPage('rules', 'en')).toBeNull();
    expect(await draftOf(admin, 'rules', 'en')).not.toBeNull();
    expect(await db().select().from(pageRevisions)).toHaveLength(1);
    expect((await pagesOf(admin)).find((row) => row.slug === 'rules' && row.language === 'en')?.status).toBe('draft');
    expect(
      await db().select({ action: modlog.action, actorId: modlog.actorId }).from(modlog).where(eq(modlog.action, 'page.unpublish')),
    ).toEqual([{ action: 'page.unpublish', actorId: people.admin.id }]);
    expect(await unpublishPageAs(admin, rules)).toEqual({ ok: false, reason: 'page.not_published' });
  });
});

describe('what a reader gets', () => {
  test('the live English page whatever their language; a stored page in a language no longer offered is kept, not listed or served', async () => {
    const { admin, people } = await world();
    await fill(admin);
    const en = { slug: 'terms', language: 'en' };
    await saved(admin, en, { title: 'Terms', bodyMd: 'English terms.' });
    // Written straight to the tables, as a version that offered the language left them: one beside a live English page, one alone.
    for (const slug of ['terms', 'about']) {
      const old = { slug, language: 'xx', title: 'Old', bodyMd: 'Old text.' };
      const [revision] = await writer()
        .insert(pageRevisions)
        .values({ ...old, effectiveAt: new Date(), publishedBy: people.admin.id })
        .returning({ id: pageRevisions.id });
      await writer()
        .insert(pages)
        .values({ ...old, publishedRevision: revision!.id, updatedBy: people.admin.id });
    }
    expect(await publishedPages('xx')).toEqual([]);
    await publishPageAs(admin, en);
    for (const language of ['en', 'xx', 'fr'])
      expect((await publishedPages(language)).map((page) => `${page.slug}/${page.language}`)).toEqual(['terms/en']);
    const { pages: listed } = value(await listPages(admin));
    expect(new Set(listed.map(({ language }) => language))).toEqual(new Set(['en']));
    expect(listed.filter(({ status }) => status !== 'missing').map(({ slug }) => slug)).toEqual(['terms']);
    expect(await db().select().from(pages).where(eq(pages.language, 'xx'))).toHaveLength(2);
    expect(await readPublishedPage('rules', 'en')).toBeNull();
  });
});

describe('seedShippedPages', () => {
  const shipped = [
    { slug: 'rules', draft: { title: 'Rules', bodyMd: 'Shipped rules.' } },
    { slug: 'terms', draft: { title: 'Terms', bodyMd: 'Shipped terms.' } },
  ] as const;

  test('adds the drafts that are missing, as English, and never overwrites one that exists', async () => {
    const { admin } = await world();
    expect(await seedShippedPages(admin, shipped)).toEqual({ ok: true, added: 2 });
    await saved(admin, rules, { title: 'My rules', bodyMd: 'Edited by the admin.' });
    expect(await seedShippedPages(admin, shipped)).toEqual({ ok: true, added: 0 });
    expect(await draftOf(admin, 'rules', 'en')).toMatchObject({ title: 'My rules', bodyMd: 'Edited by the admin.' });
    expect(await draftOf(admin, 'terms', 'en')).toMatchObject({ title: 'Terms' });
    await writer().delete(pages).where(eq(pages.slug, 'terms'));
    expect(await seedShippedPages(admin, shipped)).toEqual({ ok: true, added: 1 });
    expect(await draftOf(admin, 'rules', 'en')).toMatchObject({ title: 'My rules' });
  });

  test('is refused for anyone but an admin with two-factor, and adds nothing', async () => {
    const { people } = await world();
    expect(await seedShippedPages(person(people.user.id), shipped)).toEqual({ ok: false, reason: 'auth.admin_required' });
    expect(await db().select().from(pages)).toEqual([]);
  });
});

describe('a publish and a change of operator details at once', () => {
  test('changing a detail waits for a rechecked publish in flight, so a page is never published with half-old details', async () => {
    const { admin } = await world();
    await fill(admin);
    await saved(admin);
    // As after migrate: the setting rows exist, so there is something to lock.
    const grant = await grantFor('page.publish', admin, rules);
    const holding = gate();
    const release = gate();
    const publishing = tx(async (t) => {
      const revision = await publishPage.within(t, grant, undefined);
      holding.open();
      await release.opened;
      return revision;
    });
    await holding.opened;
    let changed = false;
    const changing = updateSettingsAs(admin, { 'operator.name': 'Someone Else' }).then(() => (changed = true));
    try {
      await expect.poll(someoneWaitsOnALock).toBe(true);
      expect(changed).toBe(false);
    } finally {
      release.open();
    }
    const { revisionId } = await publishing;
    await changing;
    const [revision] = await db().select({ bodyMd: pageRevisions.bodyMd }).from(pageRevisions).where(eq(pageRevisions.id, revisionId));
    expect(revision?.bodyMd).toContain('Test Operator');
    expect(revision?.bodyMd).not.toContain('Someone Else');
  });
});

describe('a publish and a settings save lock the operator rows the same way round', () => {
  test('the publish reads them in key order, so a writer locking in key order never deadlocks with it', async () => {
    const { admin } = await world();
    await fill(admin);
    await saved(admin);
    // Put contact.email (first in key order) after operator.name (last) in the table, so a scan
    // that is not sorted would lock operator.name first.
    const [email] = await writer().delete(siteSettings).where(eq(siteSettings.key, 'contact.email')).returning();
    await writer().insert(siteSettings).values(email!);
    const placed = await db().execute<{ key: string }>(
      sql`select key from site_settings where key in ('contact.email', 'operator.name') order by ctid`,
    );
    expect(placed.map((row) => row.key)).toEqual(['operator.name', 'contact.email']);

    // The writer holds contact.email, as settings/write.ts does when it saves it with operator.name.
    const second = gate();
    const writing = writer().transaction(async (t) => {
      await t.select().from(siteSettings).where(eq(siteSettings.key, 'contact.email')).for('no key update');
      await second.opened;
      await t.select().from(siteSettings).where(eq(siteSettings.key, 'operator.name')).for('no key update');
    });
    // The publish's read, made to scan the table rather than walk the key index.
    const publishing = writer().transaction(async (t) => {
      await t.execute(sql`set local enable_indexscan = off`);
      await t.execute(sql`set local enable_bitmapscan = off`);
      await t.execute(sql`set local enable_indexonlyscan = off`);
      return prepareRevision(t, rules, true);
    });
    await expect.poll(someoneWaitsOnALock).toBe(true);
    second.open();
    await writing;
    expect(await publishing).toMatchObject({ ok: true });
  });
});

describe('unresolvedTokens', () => {
  test('names what a publish would still find to fill, and nothing once the details are in', async () => {
    const { admin } = await world();
    await saved(admin, rules, { title: 'Rules', bodyMd: '{{OPERATOR_NAME}} {{DMCA_AGENT_NAME}} {{CONTACT_EMAIL}}' });
    expect(await tokensOf(admin, 'rules', 'en')).toEqual(['{{OPERATOR_NAME}}', '{{DMCA_AGENT_NAME}}', '{{CONTACT_EMAIL}}']);
    await updateSettingsAs(admin, { 'operator.name': 'Op', 'contact.email': 'a@b.test' });
    expect(await tokensOf(admin, 'rules', 'en')).toEqual(['{{DMCA_AGENT_NAME}}']);
    expect(await tokensOf(admin, 'terms', 'en')).toEqual([]);
  });
});
