import type { ActingPrincipal } from '@feddit-core/schema/authz';
import { siteImageMaxBytes, siteImageSlots } from '@feddit-core/schema/site-images';
import { asc, desc, eq } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { beforeEach, expect, test } from 'vitest';
import { db } from '../db/read.ts';
import { modlog } from '../db/tables/moderation.ts';
import { outbox } from '../db/tables/outbox.ts';
import { siteSettings } from '../db/tables/site.ts';
import { writer } from '../db/write.ts';
import { pngChunk, riff, webpChunk } from '../media/__fixtures__/containers.ts';
import { dirtyJpeg } from '../media/__fixtures__/dirty.ts';
import { bytes } from '../media/__fixtures__/images.ts';
import { cleanImage } from '../media/clean.ts';
import { truncateAll } from '../testing/db.ts';
import { seedAccount, seedLocalInstance, seedTwoFactor } from '../testing/seed-a.ts';
import { readSettingsChecked } from './read.ts';
import { clearSiteImageAs, findSiteImage, readSiteImages, setSiteImageAs, siteImagesKey } from './site-images.ts';
import { siteImageFiles } from './tables.ts';

// The site's own pictures: who may set them, what each slot refuses and why, what is stored, and that bytes no slot
// uses are gone.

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

/** A grey PNG of one shade, so two shades are two pictures; `extra` chunks go in before the pixels. */
function png(width: number, height = width, { shade = 0, extra = [] as Buffer[] } = {}): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width, shade)]);
  const pixels = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    ...extra,
    pngChunk('IDAT', pixels),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const hashOf = (file: Uint8Array) => createHash('sha256').update(cleanImage(file).bytes).digest('hex');
const storedHashes = async () =>
  (await db().select({ hash: siteImageFiles.hash }).from(siteImageFiles).orderBy(asc(siteImageFiles.hash))).map(({ hash }) => hash);
const changeRows = () =>
  db()
    .select({ details: modlog.details, public: modlog.public })
    .from(modlog)
    .where(eq(modlog.action, 'settings.update'))
    .orderBy(desc(modlog.createdAt));

test('a logo is stored rewritten, read without its bytes, and logged as one private row without them', async () => {
  expect(await readSiteImages()).toEqual({ logo: null, logo_dark: null, favicon: null });
  const sent = png(120, 30, { extra: [pngChunk('tEXt', Buffer.from('Comment\0secret'))] });
  expect(await setSiteImageAs(admin, 'logo', sent)).toEqual({ ok: true, changed: true });

  const logo = { hash: hashOf(sent), type: 'image/png', width: 120, height: 30 };
  expect(await readSiteImages()).toEqual({ logo, logo_dark: null, favicon: null });
  const file = await findSiteImage(logo.hash, { withBody: true });
  expect(Buffer.from(file!.body!).equals(png(120, 30))).toBe(true);
  expect(await findSiteImage(logo.hash, { withBody: false })).toEqual({
    mimeType: 'image/png',
    hash: logo.hash,
    byteSize: file!.body!.byteLength,
    body: null,
  });
  expect(await changeRows()).toEqual([
    { public: false, details: { public: false, changes: { 'site.images.logo': { before: null, after: logo } } } },
  ]);
  const events = await db().select({ payload: outbox.payload }).from(outbox).where(eq(outbox.type, 'settings.site_images_changed'));
  expect(events.map(({ payload }) => payload)).toMatchObject([{ slot: 'logo', actorId: admin.actorId }]);
  // Outside the settings contract, so no settings patch reaches it.
  expect(Object.keys((await readSettingsChecked()).values)).not.toContain(siteImagesKey);
});

test('replacing and clearing delete bytes no slot uses; two slots may share a picture; the same again writes nothing', async () => {
  const [first, second, icon] = [png(40, 20), png(40, 20, { shade: 200 }), png(180)];
  await setSiteImageAs(admin, 'logo', first);
  await setSiteImageAs(admin, 'logo_dark', first);
  await setSiteImageAs(admin, 'favicon', icon);
  expect(await storedHashes()).toEqual([hashOf(first), hashOf(icon)].sort());

  // The dark logo still uses the first picture.
  await setSiteImageAs(admin, 'logo', second);
  expect(await storedHashes()).toEqual([hashOf(first), hashOf(second), hashOf(icon)].sort());
  await setSiteImageAs(admin, 'logo_dark', second);
  expect(await storedHashes()).toEqual([hashOf(second), hashOf(icon)].sort());
  expect(await findSiteImage(hashOf(first), { withBody: true })).toBeNull();

  const rows = (await changeRows()).length;
  expect(await setSiteImageAs(admin, 'logo', second)).toEqual({ ok: true, changed: false });
  for (const slot of siteImageSlots) expect(await clearSiteImageAs(admin, slot)).toEqual({ ok: true, changed: true });
  expect(await clearSiteImageAs(admin, 'logo')).toEqual({ ok: true, changed: false });
  expect((await changeRows()).length).toBe(rows + 3);
  expect(await storedHashes()).toEqual([]);
  expect(await readSiteImages()).toEqual({ logo: null, logo_dark: null, favicon: null });
});

test('two admins setting different slots at once both keep their picture', async () => {
  const [logo, dark] = [png(40, 20), png(40, 20, { shade: 200 })];
  await Promise.all([setSiteImageAs(admin, 'logo', logo), setSiteImageAs(admin, 'logo_dark', dark)]);
  expect(await readSiteImages()).toMatchObject({ logo: { hash: hashOf(logo) }, logo_dark: { hash: hashOf(dark) } });
  expect(await storedHashes()).toEqual([hashOf(logo), hashOf(dark)].sort());
});

test('a logo may be a JPEG or a WebP; a JPEG that its orientation turns is measured as shown', async () => {
  await setSiteImageAs(admin, 'logo', dirtyJpeg(6));
  expect((await readSiteImages()).logo).toMatchObject({ type: 'image/jpeg', width: 16, height: 24 });
  await setSiteImageAs(admin, 'logo', dirtyJpeg(1));
  expect((await readSiteImages()).logo).toMatchObject({ type: 'image/jpeg', width: 24, height: 16 });
  await setSiteImageAs(admin, 'logo', bytes('webpLossless'));
  expect((await readSiteImages()).logo).toMatchObject({ type: 'image/webp', width: 24, height: 16 });
});

test('each file a slot does not take is refused with its own reason and stores nothing', async () => {
  // The still WebP's one image chunk, as the only frame of an animation.
  const still = bytes('webpLossy').subarray(12);
  const canvas = Buffer.alloc(10);
  canvas[0] = 0x02;
  canvas.writeUIntLE(23, 4, 3);
  canvas.writeUIntLE(15, 7, 3);
  const frame = Buffer.alloc(16);
  frame.writeUIntLE(23, 6, 3);
  frame.writeUIntLE(15, 9, 3);
  const animatedWebp = riff([
    webpChunk('VP8X', canvas),
    webpChunk('ANIM', Buffer.alloc(6)),
    webpChunk('ANMF', Buffer.concat([frame, still])),
  ]);
  const animatedPng = png(180, 180, { extra: [pngChunk('acTL', Buffer.from([0, 0, 0, 1, 0, 0, 0, 0]))] });
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
  const wide = Buffer.from(png(1));
  // A header that claims 9000 by 1; only the cleaner's structure and size checks read it.
  const wideHeader = Buffer.alloc(13);
  wideHeader.writeUInt32BE(9000, 0);
  wideHeader.writeUInt32BE(1, 4);
  wideHeader.set([8, 0, 0, 0, 0], 8);
  pngChunk('IHDR', wideHeader).copy(wide, 8);

  const refused = [
    ['logo', Buffer.alloc(siteImageMaxBytes + 1, 0xff), 'site_image.too_large'],
    ['logo', bytes('gif'), 'site_image.unsupported_type'],
    ['logo', svg, 'site_image.unsupported_type'],
    ['logo', Buffer.alloc(0), 'site_image.unsupported_type'],
    ['logo_dark', bytes('jpeg').subarray(0, 300), 'site_image.invalid'],
    ['logo', wide, 'site_image.dimensions_too_large'],
    ['logo', animatedPng, 'site_image.animated'],
    ['logo', animatedWebp, 'site_image.animated'],
    ['favicon', bytes('jpeg'), 'site_image.favicon_not_png'],
    ['favicon', bytes('webpLossy'), 'site_image.favicon_not_png'],
    ['favicon', png(200, 190), 'site_image.favicon_not_square'],
    ['favicon', png(179), 'site_image.favicon_too_small'],
  ] as const;
  for (const [slot, file, reason] of refused) expect(await setSiteImageAs(admin, slot, file), reason).toEqual({ ok: false, reason });
  expect(await storedHashes()).toEqual([]);
  expect(await changeRows()).toEqual([]);
});

test('only an admin with two-factor on may set or clear, and a refusal says nothing about the file', async () => {
  const noCode = await seedAccount('noor', { role: 'admin' });
  const unguarded: ActingPrincipal = { kind: 'local', actorId: noCode.actorId, siteRole: 'admin' };
  await setSiteImageAs(admin, 'logo', png(40, 20));
  for (const [who, reason] of [
    [member, 'auth.admin_required'],
    [unguarded, 'admin.two_factor_required'],
  ] as const) {
    expect(await setSiteImageAs(who, 'logo', bytes('gif'))).toEqual({ ok: false, reason });
    expect(await clearSiteImageAs(who, 'logo')).toEqual({ ok: false, reason });
  }
  expect(await storedHashes()).toEqual([hashOf(png(40, 20))]);
});

test('a row that no longer reads as pictures is none, and an address that is no hash finds nothing', async () => {
  await writer()
    .insert(siteSettings)
    .values({ key: siteImagesKey, value: { logo: 'x' } });
  expect(await readSiteImages()).toEqual({ logo: null, logo_dark: null, favicon: null });
  for (const hash of ['', 'x', 'AB'.repeat(32), 'ab'.repeat(32)]) expect(await findSiteImage(hash, { withBody: true })).toBeNull();
});
