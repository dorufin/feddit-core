import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { customPageAddressForm, type CustomPageShown, type CustomPageStatus } from '@feddit-core/schema/custom-pages';
import { Uuid } from '@feddit-core/schema/ids';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { adminReader } from '../authz/admin-read.ts';
import { db, type Queryable } from '../db/read.ts';
import { actors } from '../db/tables/actors.ts';
import type { Result } from '../identity/result.ts';
import { customPageRevisions, customPages } from './tables.ts';

/** A custom page as the admin pages list it: its draft's title, address and form, and what is live. */
export type CustomPageRow = {
  id: Uuid;
  title: string;
  address: string;
  shown: CustomPageShown;
  status: CustomPageStatus;
  /** How many times the draft was saved; a save or a publish names the one it was made from. */
  version: number;
  /** What visitors get, and who published it when; null while the page is not live. */
  published: { title: string; address: string; at: string; by: string | null } | null;
  edited: { at: string; by: string };
};

const editor = alias(actors, 'editor');
const publisher = alias(actors, 'publisher');

const rows = (q: Queryable, withCode: boolean) =>
  q
    .select({
      id: customPages.id,
      title: customPages.title,
      address: customPages.address,
      shown: customPages.shown,
      version: customPages.version,
      code: withCode ? customPages.code : sql<string>`''`,
      updatedAt: customPages.updatedAt,
      editedBy: editor.name,
      liveTitle: customPageRevisions.title,
      liveAddress: customPageRevisions.address,
      liveAt: customPageRevisions.createdAt,
      liveBy: publisher.name,
      // Compared here, so listing the pages reads none of their code.
      same: sql<boolean>`(${customPages.title}, ${customPages.address}, ${customPages.shown}, ${customPages.code}) = (${customPageRevisions.title}, ${customPageRevisions.address}, ${customPageRevisions.shown}, ${customPageRevisions.code})`,
    })
    .from(customPages)
    .innerJoin(editor, eq(editor.id, customPages.updatedBy))
    .leftJoin(customPageRevisions, eq(customPageRevisions.id, customPages.publishedRevision))
    .leftJoin(publisher, eq(publisher.id, customPageRevisions.publishedBy));

function pageRow(row: Awaited<ReturnType<typeof rows>>[number]): CustomPageRow {
  const { id, title, address, shown, version, liveTitle, liveAddress, liveAt } = row;
  const live = liveTitle !== null && liveAddress !== null && liveAt !== null;
  return {
    id,
    title,
    address,
    shown,
    version,
    status: !live ? 'draft' : row.same ? 'published' : 'changed',
    published: live ? { title: liveTitle, address: liveAddress, at: liveAt.toISOString(), by: row.liveBy } : null,
    edited: { at: row.updatedAt.toISOString(), by: row.editedBy },
  };
}

/** Every custom page, by title; for an admin only (adminReader). */
export async function listCustomPages(viewer: ActingPrincipal | null, q: Queryable = db()): Promise<Result<{ pages: CustomPageRow[] }>> {
  const allowed = await adminReader(viewer, q);
  if (!allowed.ok) return allowed;
  return { ok: true, pages: (await rows(q, false).orderBy(asc(customPages.title), asc(customPages.id))).map(pageRow) };
}

/** One custom page with its draft's code; for an admin only (adminReader). */
export async function readCustomPage(
  viewer: ActingPrincipal | null,
  id: string,
  q: Queryable = db(),
): Promise<Result<{ page: CustomPageRow & { code: string } }>> {
  const allowed = await adminReader(viewer, q);
  if (!allowed.ok) return allowed;
  if (!Uuid.allows(id)) return { ok: false, reason: 'target.not_found' };
  const [row] = await rows(q, true).where(eq(customPages.id, id));
  return row ? { ok: true, page: { ...pageRow(row), code: row.code } } : { ok: false, reason: 'target.not_found' };
}

export type LiveCustomPage = { id: Uuid; title: string; address: string; shown: CustomPageShown };

/** The live pages' revisions: only a revision a page points at is ever served. */
const liveColumns = {
  id: customPages.id,
  title: customPageRevisions.title,
  address: customPageRevisions.address,
  shown: customPageRevisions.shown,
};
const live = (q: Queryable) =>
  q.select(liveColumns).from(customPages).innerJoin(customPageRevisions, eq(customPageRevisions.id, customPages.publishedRevision));

/** The page live at an address, or null: `/<address>` asks on every visit, so an unpublish holds at once. */
export async function customPageAt(address: string, q: Queryable = db()): Promise<LiveCustomPage | null> {
  // Whatever a visitor typed: an address no page can have, one the database cannot hold among them, is not asked for.
  if (!customPageAddressForm.test(address)) return null;
  return (await live(q).where(eq(customPageRevisions.address, address)))[0] ?? null;
}

/**
 * Every live custom page, by title: for the sidebar and its editor. A light read (no code), made for each document as
 * the shell's other lists are and kept by the root loader from there (web shell/root-data.ts).
 */
export async function publishedCustomPages(q: Queryable = db()): Promise<Pick<LiveCustomPage, 'id' | 'title' | 'address'>[]> {
  return (await live(q).orderBy(asc(customPageRevisions.title), asc(customPages.id))).map(({ id, title, address }) => ({
    id,
    title,
    address,
  }));
}

/** What a live page's document is made of, by the page's id; null for a page that is not live. */
export async function customPageDocument(id: string, q: Queryable = db()): Promise<(LiveCustomPage & { code: string }) | null> {
  if (!Uuid.allows(id)) return null;
  const [page] = await q
    .select({ ...liveColumns, code: customPageRevisions.code })
    .from(customPages)
    .innerJoin(customPageRevisions, eq(customPageRevisions.id, customPages.publishedRevision))
    .where(eq(customPages.id, id));
  return page ?? null;
}

/** The code of published revisions, by id: a modlog row's before and after, which web shows to admins only. */
export async function customPageRevisionCode(ids: readonly Uuid[], q: Queryable = db()): Promise<Map<Uuid, string>> {
  if (ids.length === 0) return new Map();
  const found = await q
    .select({ id: customPageRevisions.id, code: customPageRevisions.code })
    .from(customPageRevisions)
    .where(inArray(customPageRevisions.id, [...ids]));
  return new Map(found.map(({ id, code }) => [id, code]));
}
