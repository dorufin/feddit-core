import type { ActingPrincipal, Principal } from '@feddit-core/schema/authz';
import type { RefusalReason } from '@feddit-core/schema/refusal';
import type { SidebarLayout } from '@feddit-core/schema/sidebar';
import { checkSidebarLayout, SidebarLayoutShape } from '@feddit-core/schema/sidebar-check';
import { type } from 'arktype';
import { eq, sql } from 'drizzle-orm';
import { isDeepStrictEqual } from 'node:util';
import { adminReader } from '../authz/admin-read.ts';
import { authorize } from '../authz/authorize.ts';
import { db, type Queryable } from '../db/read.ts';
import { siteSettings } from '../db/tables/site.ts';
import { refusedAsResult } from '../identity/result.ts';
import { writeModlog } from '../modlog/write.ts';
import { defineMutation } from '../tx/mutation.ts';

// The sidebar's layout (admin Sidebar tab; schema sidebar.ts): one site_settings row, `sidebar.layout`, outside the
// settings contract as custom code's rows are, so the Settings page, /api/v1 and settings.updated never carry it.
// No row is the default sidebar, and so is a row that no longer reads as a layout: one bad row never takes the
// sidebar off every page. Any admin with two-factor on (settings.update) saves it or restores the default, which
// takes the row away; each change is a private modlog row with the layout before and after.

export const sidebarKey = 'sidebar.layout';

const readable = (value: unknown): SidebarLayout | null => {
  const layout = SidebarLayoutShape(value);
  return layout instanceof type.errors ? null : layout;
};

/** The stored layout, or null for the default sidebar: the shell reads it on every page (web shell/data.ts). */
export async function readSidebarLayout(q: Queryable = db()): Promise<SidebarLayout | null> {
  const [row] = await q.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, sidebarKey));
  return row ? readable(row.value) : null;
}

/** The admin tab's view: the stored layout (null for the default); for an admin with two-factor only (adminReader). */
export async function sidebarAdmin(
  viewer: ActingPrincipal | null,
): Promise<{ ok: true; layout: SidebarLayout | null } | { ok: false; reason: RefusalReason }> {
  const q = db();
  const allowed = await adminReader(viewer, q);
  if (!allowed.ok) return allowed;
  return { ok: true, layout: await readSidebarLayout(q) };
}

/**
 * Stores the layout, or with null takes the row away (the default sidebar), under a lock on the row's name so two
 * admins saving take turns. Writes nothing when it is what is stored already. A change writes one private modlog row
 * (settings.update) with the layout before and after, null for the default, and emits settings.sidebar_changed.
 */
export const changeSidebar = defineMutation({
  action: 'settings.update',
  emits: ['settings.sidebar_changed'],
  recheck: true,
  async run(t, grant, input: { layout: SidebarLayout | null }): Promise<{ changed: boolean }> {
    // The target comes from the grant: a settings.update grant for any other keys does not reach this row.
    if (grant.subject.keys.length !== 1 || grant.subject.keys[0] !== sidebarKey)
      throw new TypeError(`changeSidebar needs a grant for ${sidebarKey} alone`);
    await t.db.execute(sql`select pg_advisory_xact_lock(hashtext(${sidebarKey}))`);
    const [row] = await t.db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, sidebarKey));
    const before = row ? readable(row.value) : null;
    if (row && isDeepStrictEqual(row.value, input.layout)) return { changed: false };
    if (!row && input.layout === null) return { changed: false };
    if (input.layout === null) await t.db.delete(siteSettings).where(eq(siteSettings.key, sidebarKey));
    else
      await t.db
        .insert(siteSettings)
        .values({ key: sidebarKey, value: input.layout, updatedBy: grant.actorId })
        .onConflictDoUpdate({ target: siteSettings.key, set: { value: input.layout, updatedBy: grant.actorId, updatedAt: sql`now()` } });
    const modlogId = await writeModlog(t.db, grant, {
      community: null,
      target: null,
      reason: null,
      details: { public: false, changes: { [sidebarKey]: { before, after: input.layout } } },
    });
    await t.emit({ type: 'settings.sidebar_changed', v: 1, actorId: grant.actorId, modlogId });
    return { changed: true };
  },
});

/**
 * changeSidebar for web: authorize first (an admin with two-factor on, as every settings write), so only an admin
 * learns whether a layout is acceptable; then `settings.invalid` for a layout that breaks a rule (schema
 * sidebar-check.ts). `layout` null restores the default sidebar.
 */
export async function changeSidebarAs(
  principal: Principal,
  layout: unknown,
): Promise<{ ok: true; changed: boolean } | { ok: false; reason: RefusalReason }> {
  const decision = await authorize('settings.update', principal, { keys: [sidebarKey] });
  if (!decision.ok) return decision;
  if (layout === null) return refusedAsResult(() => changeSidebar(decision.grant, { layout: null }));
  const checked = checkSidebarLayout(layout);
  if (!checked.ok) return { ok: false, reason: 'settings.invalid' };
  return refusedAsResult(() => changeSidebar(decision.grant, { layout: checked.layout }));
}
