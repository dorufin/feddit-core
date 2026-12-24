import type { Principal } from '@feddit-core/schema/authz';
import { customCodeText, utf8Bytes } from '@feddit-core/schema/custom-code';
import { customPageMaxBytes, customPagesMax, customPageTitleMax, type CustomPageShown } from '@feddit-core/schema/custom-pages';
import { Uuid } from '@feddit-core/schema/ids';
import type { RefusalReason } from '@feddit-core/schema/refusal';
import { eq, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { authorize } from '../authz/authorize.ts';
import type { WriteTx } from '../db/write.ts';
import { refusedAsResult, type Result } from '../identity/result.ts';
import { writeModlog } from '../modlog/write.ts';
import { storable } from '../storable.ts';
import { defineMutation } from '../tx/mutation.ts';
import { Refused } from '../tx/refused.ts';
import { addressProblem } from './address.ts';
import { customPageRevisions, customPages } from './tables.ts';

// Custom pages' writes. A save changes the draft alone; a publish copies title, address, form and code into a revision
// and points the page at it, so the four go live together and the old address stops. Every write takes one lock, so the
// limit, the free addresses and the version are checked against what the last write left. A publish, an unpublish and
// the deletion of a live page are public modlog rows naming the page; a draft that was never seen is none of the
// public's business: saving it is not logged, as a built-in page's is not, and deleting it is a private row.

export type CustomPageDraft = { title: string; address: string; shown: CustomPageShown; code: string };

/** The writes take turns; held to the end of the transaction. */
const takeTurn = (db: WriteTx) => db.execute(sql`select pg_advisory_xact_lock(hashtext('custom_pages'))`);

const pageRow = async (db: WriteTx, id: Uuid) => (await db.select().from(customPages).where(eq(customPages.id, id)))[0];
const revisionRow = async (db: WriteTx, id: Uuid | null) =>
  id ? (await db.select().from(customPageRevisions).where(eq(customPageRevisions.id, id)))[0] : undefined;

const same = (a: CustomPageDraft, b: CustomPageDraft) =>
  a.title === b.title && a.address === b.address && a.shown === b.shown && a.code === b.code;

/** Saves a draft. `version` is the one it was made from, null for a page that does not exist yet. Writes nothing when nothing changed. */
export const saveCustomPage = defineMutation({
  action: 'custom_page.save',
  emits: ['custom_page.changed'],
  recheck: true,
  async run(t, grant, { draft, version }: { draft: CustomPageDraft; version: number | null }): Promise<{ id: Uuid; version: number }> {
    const refuse = (reason: RefusalReason) => new Refused('custom_page.save', reason);
    const { id } = grant.subject;
    await takeTurn(t.db);
    const others = await t.db
      .select({ id: customPages.id, address: customPages.address, live: customPageRevisions.address })
      .from(customPages)
      .leftJoin(customPageRevisions, eq(customPageRevisions.id, customPages.publishedRevision));
    const row = await pageRow(t.db, id);
    if (version === null) {
      if (row) throw refuse('custom_page.changed');
      if (others.length >= customPagesMax) throw refuse('custom_page.limit');
    } else {
      if (!row) throw refuse('target.not_found');
      if (row.version !== version) throw refuse('custom_page.changed');
      if (same(row, draft)) return { id, version };
    }
    // The address another page is live at counts too: its own draft may have moved on.
    if (others.some((other) => other.id !== id && (other.address === draft.address || other.live === draft.address)))
      throw refuse('custom_page.address_taken');
    const { title, address, shown, code } = draft;
    const written = { title, address, shown, code, updatedBy: grant.actorId };
    const next = (version ?? 0) + 1;
    if (row)
      await t.db
        .update(customPages)
        .set({ ...written, version: next, updatedAt: sql`clock_timestamp()` })
        .where(eq(customPages.id, id));
    else await t.db.insert(customPages).values({ id, ...written });
    await t.emit({ type: 'custom_page.changed', v: 1, pageId: id, change: 'saved', revisionId: null, actorId: grant.actorId });
    return { id, version: next };
  },
});

/** Puts the draft live, if it is still the `version` the admin saw. Writes nothing when what is live is the same already. */
export const publishCustomPage = defineMutation({
  action: 'custom_page.publish',
  emits: ['custom_page.changed'],
  recheck: true,
  async run(t, grant, { version }: { version: number }): Promise<{ revisionId: Uuid }> {
    const refuse = (reason: RefusalReason) => new Refused('custom_page.publish', reason);
    const { id } = grant.subject;
    await takeTurn(t.db);
    const page = await pageRow(t.db, id);
    if (!page) throw refuse('target.not_found');
    if (page.version !== version) throw refuse('custom_page.changed');
    const live = await revisionRow(t.db, page.publishedRevision);
    if (live && same(live, page)) return { revisionId: live.id };
    // A route added since the draft was saved may have taken its address.
    if (addressProblem(page.address)) throw refuse('custom_page.address_reserved');
    const revisionId = uuidv7();
    const { title, address, shown, code } = page;
    await t.db.insert(customPageRevisions).values({ id: revisionId, pageId: id, title, address, shown, code, publishedBy: grant.actorId });
    await t.db.update(customPages).set({ publishedRevision: revisionId }).where(eq(customPages.id, id));
    await writeModlog(t.db, grant, {
      community: null,
      target: null,
      reason: null,
      details: { customPage: { id, title, address, before: live?.id ?? null, after: revisionId } },
    });
    await t.emit({ type: 'custom_page.changed', v: 1, pageId: id, change: 'published', revisionId, actorId: grant.actorId });
    return { revisionId };
  },
});

/** Takes a page off the site; the draft and every revision stay. */
export const unpublishCustomPage = defineMutation({
  action: 'custom_page.unpublish',
  emits: ['custom_page.changed'],
  recheck: true,
  async run(t, grant, _input: undefined) {
    const { id } = grant.subject;
    await takeTurn(t.db);
    const page = await pageRow(t.db, id);
    if (!page) throw new Refused('custom_page.unpublish', 'target.not_found');
    const live = await revisionRow(t.db, page.publishedRevision);
    if (!live) throw new Refused('custom_page.unpublish', 'custom_page.not_published');
    await t.db.update(customPages).set({ publishedRevision: null }).where(eq(customPages.id, id));
    await writeModlog(t.db, grant, {
      community: null,
      target: null,
      reason: null,
      details: { customPage: { id, title: live.title, address: live.address, before: live.id, after: null } },
    });
    await t.emit({ type: 'custom_page.changed', v: 1, pageId: id, change: 'unpublished', revisionId: null, actorId: grant.actorId });
    return {};
  },
});

/** Deletes a page and its draft, taking it off the site; what was published stays in custom_page_revisions. */
export const deleteCustomPage = defineMutation({
  action: 'custom_page.delete',
  emits: ['custom_page.changed'],
  recheck: true,
  async run(t, grant, _input: undefined) {
    const { id } = grant.subject;
    await takeTurn(t.db);
    const page = await pageRow(t.db, id);
    if (!page) throw new Refused('custom_page.delete', 'target.not_found');
    const live = await revisionRow(t.db, page.publishedRevision);
    await t.db.delete(customPages).where(eq(customPages.id, id));
    const { title, address } = live ?? page;
    await writeModlog(t.db, grant, {
      community: null,
      target: null,
      reason: null,
      details: { public: live !== undefined, customPage: { id, title, address, before: live?.id ?? null, after: null } },
    });
    await t.emit({ type: 'custom_page.changed', v: 1, pageId: id, change: 'deleted', revisionId: null, actorId: grant.actorId });
    return {};
  },
});

/** The draft as it is stored (the title trimmed, newlines as LF), or why its fields are refused. */
function checked(draft: CustomPageDraft): { ok: true; draft: CustomPageDraft } | { ok: false; reason: RefusalReason } {
  const title = draft.title.trim();
  const code = customCodeText(draft.code);
  if (title === '' || title.length > customPageTitleMax || !storable.allows(title) || !storable.allows(code))
    return { ok: false, reason: 'custom_page.invalid' };
  const problem = addressProblem(draft.address);
  if (problem)
    return {
      ok: false,
      reason: problem.kind === 'reserved' || problem.kind === 'built-in' ? 'custom_page.address_reserved' : 'custom_page.address_invalid',
    };
  if (utf8Bytes(code) > customPageMaxBytes) return { ok: false, reason: 'custom_page.too_large' };
  return { ok: true, draft: { title, address: draft.address, shown: draft.shown, code } };
}

/** saveCustomPage for web and the API: the admin first, then the fields. Without `page` it makes a new one. */
export async function saveCustomPageAs(
  principal: Principal,
  page: { id: string; version: number } | null,
  draft: CustomPageDraft,
): Promise<Result<{ id: Uuid; version: number }>> {
  const decision = await authorize('custom_page.save', principal, { id: page?.id ?? uuidv7() });
  if (!decision.ok) return decision;
  if (!Uuid.allows(decision.grant.subject.id)) return { ok: false, reason: 'target.not_found' };
  const fields = checked(draft);
  if (!fields.ok) return fields;
  return refusedAsResult(() => saveCustomPage(decision.grant, { draft: fields.draft, version: page?.version ?? null }));
}

/** publishCustomPage for web and the API. */
export async function publishCustomPageAs(principal: Principal, id: string, version: number): Promise<Result<{ revisionId: Uuid }>> {
  const decision = await authorize('custom_page.publish', principal, { id });
  if (!decision.ok) return decision;
  if (!Uuid.allows(id)) return { ok: false, reason: 'target.not_found' };
  return refusedAsResult(() => publishCustomPage(decision.grant, { version }));
}

/** unpublishCustomPage for web and the API. */
export async function unpublishCustomPageAs(principal: Principal, id: string): Promise<Result<object>> {
  const decision = await authorize('custom_page.unpublish', principal, { id });
  if (!decision.ok) return decision;
  if (!Uuid.allows(id)) return { ok: false, reason: 'target.not_found' };
  return refusedAsResult(() => unpublishCustomPage(decision.grant, undefined));
}

/** deleteCustomPage for web and the API. */
export async function deleteCustomPageAs(principal: Principal, id: string): Promise<Result<object>> {
  const decision = await authorize('custom_page.delete', principal, { id });
  if (!decision.ok) return decision;
  if (!Uuid.allows(id)) return { ok: false, reason: 'target.not_found' };
  return refusedAsResult(() => deleteCustomPage(decision.grant, undefined));
}
