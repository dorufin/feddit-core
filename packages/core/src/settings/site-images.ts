import type { Principal } from '@feddit-core/schema/authz';
import type { RefusalReason } from '@feddit-core/schema/refusal';
import {
  faviconMinSide,
  siteImageMaxBytes,
  siteImageSlots,
  siteImageTypes,
  type SiteImage,
  type SiteImages,
  type SiteImageSlot,
  type SiteImageType,
} from '@feddit-core/schema/site-images';
import { type } from 'arktype';
import { eq, notInArray, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { authorize } from '../authz/authorize.ts';
import { db, type Queryable } from '../db/read.ts';
import { siteSettings } from '../db/tables/site.ts';
import { refusedAsResult } from '../identity/result.ts';
import { cleanImage, ImageError, type CleanImage } from '../media/clean.ts';
import { isAnimated, shownSize } from '../media/image/facts.ts';
import { sniffRaster } from '../media/sniff.ts';
import { writeModlog } from '../modlog/write.ts';
import { defineMutation } from '../tx/mutation.ts';
import { siteImageFiles } from './tables.ts';

// The site's own logo, dark logo and favicon (schema site-images.ts): one site_settings row, `site.images`, outside the
// settings contract as the sidebar's is, so no settings patch can name a picture nothing has checked. The bytes are in
// site_image_files, not the bucket: they work with uploads and object storage off. They are not scanned, unlike
// members' uploads. Any admin with two-factor on (settings.update) sets or clears a slot.

export const siteImagesKey = 'site.images';

const none = (): SiteImages => ({ logo: null, logo_dark: null, favicon: null });

const Stored = type({
  hash: /^[0-9a-f]{64}$/,
  type: type.enumerated(...siteImageTypes),
  width: 'number.integer > 0',
  height: 'number.integer > 0',
});
const StoredImages = type({ logo: Stored.or('null'), logo_dark: Stored.or('null'), favicon: Stored.or('null') });

/** Each slot's picture, null for none; never the bytes. Every page reads it (web shell/data.ts), so an unreadable row is no pictures rather than an error. */
export async function readSiteImages(q: Queryable = db()): Promise<SiteImages> {
  const [row] = await q.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, siteImagesKey));
  const images = StoredImages(row?.value);
  return images instanceof type.errors ? none() : images;
}

export type SiteImageFile = { mimeType: SiteImageType; hash: string; byteSize: number; body: Uint8Array | null };

/** The picture stored under `hash`, with its bytes unless `withBody` is false (a HEAD request), or null. */
export async function findSiteImage(hash: string, options: { withBody: boolean }): Promise<SiteImageFile | null> {
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  const [row] = await db()
    .select({
      mimeType: siteImageFiles.mimeType,
      byteSize: sql<number>`octet_length(${siteImageFiles.bytes})`,
      ...(options.withBody && { body: siteImageFiles.bytes }),
    })
    .from(siteImageFiles)
    .where(eq(siteImageFiles.hash, hash));
  return row ? { mimeType: row.mimeType, hash, byteSize: row.byteSize, body: row.body ?? null } : null;
}

const cleanRefusals = {
  unsupported: 'site_image.unsupported_type',
  invalid: 'site_image.invalid',
  too_large: 'site_image.dimensions_too_large',
} as const satisfies Record<ImageError['code'], RefusalReason>;

type Prepared = { image: SiteImage; bytes: Uint8Array };

/** The file rewritten by cleanImage and described, or why the slot does not take it. */
function prepare(slot: SiteImageSlot, sent: Uint8Array): ({ ok: true } & Prepared) | { ok: false; reason: RefusalReason } {
  const refuse = (reason: RefusalReason) => ({ ok: false as const, reason });
  if (sent.byteLength > siteImageMaxBytes) return refuse('site_image.too_large');
  const sniffed = sniffRaster(sent);
  const mimeType = siteImageTypes.find((allowed) => allowed === sniffed);
  if (slot === 'favicon' && mimeType !== 'image/png') return refuse('site_image.favicon_not_png');
  if (!mimeType) return refuse('site_image.unsupported_type');
  let clean: CleanImage;
  try {
    clean = cleanImage(sent);
  } catch (error) {
    if (error instanceof ImageError) return refuse(cleanRefusals[error.code]);
    throw error;
  }
  if (isAnimated(clean)) return refuse('site_image.animated');
  const { width, height } = shownSize(clean);
  if (slot === 'favicon' && width !== height) return refuse('site_image.favicon_not_square');
  if (slot === 'favicon' && width < faviconMinSide) return refuse('site_image.favicon_too_small');
  const hash = createHash('sha256').update(clean.bytes).digest('hex');
  return { ok: true, image: { hash, type: mimeType, width, height }, bytes: clean.bytes };
}

/**
 * Puts a picture in a slot, or with null empties it, under a lock on the row's name so two admins take turns, and deletes
 * the bytes no slot uses any more in the same transaction. Writes no change when the slot already holds that picture.
 * A change writes one private modlog row (settings.update) with the slot's picture before and after (never its bytes)
 * and emits settings.site_images_changed.
 */
export const changeSiteImage = defineMutation({
  action: 'settings.update',
  emits: ['settings.site_images_changed'],
  recheck: true,
  async run(t, grant, input: { slot: SiteImageSlot; picture: Prepared | null }): Promise<{ changed: boolean }> {
    // The target comes from the grant: a settings.update grant for any other keys does not reach this row.
    if (grant.subject.keys.length !== 1 || grant.subject.keys[0] !== siteImagesKey)
      throw new TypeError(`changeSiteImage needs a grant for ${siteImagesKey} alone`);
    await t.db.execute(sql`select pg_advisory_xact_lock(hashtext(${siteImagesKey}))`);
    const { slot, picture } = input;
    const before = await readSiteImages(t.db);
    const after: SiteImages = { ...before, [slot]: picture?.image ?? null };
    if (isDeepStrictEqual(before, after)) return { changed: false };
    if (picture)
      await t.db
        .insert(siteImageFiles)
        .values({ hash: picture.image.hash, mimeType: picture.image.type, bytes: picture.bytes })
        .onConflictDoNothing();
    await t.db
      .insert(siteSettings)
      .values({ key: siteImagesKey, value: after, updatedBy: grant.actorId })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value: after, updatedBy: grant.actorId, updatedAt: sql`now()` } });
    const used = siteImageSlots.flatMap((each) => after[each]?.hash ?? []);
    await t.db.delete(siteImageFiles).where(used.length > 0 ? notInArray(siteImageFiles.hash, used) : undefined);
    const modlogId = await writeModlog(t.db, grant, {
      community: null,
      target: null,
      reason: null,
      details: { public: false, changes: { [`${siteImagesKey}.${slot}`]: { before: before[slot], after: after[slot] } } },
    });
    await t.emit({ type: 'settings.site_images_changed', v: 1, slot, actorId: grant.actorId, modlogId });
    return { changed: true };
  },
});

type Changed = { ok: true; changed: boolean } | { ok: false; reason: RefusalReason };

/**
 * Sets a slot from a file's bytes as sent, for web: authorize first (an admin with two-factor on, as every settings
 * write), so only an admin learns whether a file is acceptable; then a `site_image.*` reason for a file the slot does
 * not take. What is stored is cleanImage's output, never the file as sent.
 */
export async function setSiteImageAs(principal: Principal, slot: SiteImageSlot, sent: Uint8Array): Promise<Changed> {
  const decision = await authorize('settings.update', principal, { keys: [siteImagesKey] });
  if (!decision.ok) return decision;
  const prepared = prepare(slot, sent);
  if (!prepared.ok) return prepared;
  const { image, bytes } = prepared;
  return refusedAsResult(() => changeSiteImage(decision.grant, { slot, picture: { image, bytes } }));
}

/** Empties a slot, for web; one that is empty already is left as it is. */
export async function clearSiteImageAs(principal: Principal, slot: SiteImageSlot): Promise<Changed> {
  const decision = await authorize('settings.update', principal, { keys: [siteImagesKey] });
  if (!decision.ok) return decision;
  return refusedAsResult(() => changeSiteImage(decision.grant, { slot, picture: null }));
}
