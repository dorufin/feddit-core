import { deflateSync } from 'node:zlib';
import type { ActingPrincipal } from '../../packages/schema/src/authz.ts';
import { siteImageSlots, type SiteImageSlot } from '../../packages/schema/src/site-images.ts';
import { pngChunk } from '../../packages/core/src/media/__fixtures__/containers.ts';
import { clearSiteImageAs, setSiteImageAs } from '../../packages/core/src/settings/site-images.ts';
import { seedAccount, seedTwoFactor } from '../../packages/core/src/testing/seed-a.ts';

// The site's own logo, dark logo and favicon on the lane database, for serial specs (every page reads them).

/** A PNG of one colour, so two colours are two pictures. */
export function png(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([r, g, b]))]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

let admin: Promise<ActingPrincipal> | undefined;

/** Sets each slot given and empties the others, as an admin of its own. */
export async function setSitePictures(pictures: Partial<Record<SiteImageSlot, Buffer>>): Promise<void> {
  admin ??= (async () => {
    const { userId, actorId } = await seedAccount(`pictures_${Math.random().toString(36).slice(2, 8)}`, { role: 'admin' });
    await seedTwoFactor(userId);
    return { kind: 'local', actorId, siteRole: 'admin' };
  })();
  for (const slot of siteImageSlots) {
    const picture = pictures[slot];
    const changed = await (picture ? setSiteImageAs(await admin, slot, picture) : clearSiteImageAs(await admin, slot));
    if (!changed.ok) throw new Error(`${slot}: ${changed.reason}`);
  }
}
