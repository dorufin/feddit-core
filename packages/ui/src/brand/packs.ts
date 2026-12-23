import type { SiteBrand } from '@feddit-core/schema/site-settings';
import { pack as feddit } from './feddit/pack.ts';
import type { BrandPack } from './pack.ts';

/** Every checked-in pack by its `site.brand` id; the schema's list and this one must name the same packs. */
const packs = { feddit } satisfies Record<Exclude<SiteBrand, ''>, BrandPack>;

/** The pack a `site.brand` value names, or null for none. */
export function brandPack(id: Exclude<SiteBrand, ''>): BrandPack;
export function brandPack(id: SiteBrand): BrandPack | null;
export function brandPack(id: SiteBrand): BrandPack | null {
  return id === '' ? null : packs[id];
}
