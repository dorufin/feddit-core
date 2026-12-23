import type { refusals } from '@feddit-core/schema/refusals/site-images';
import { siteImageMaxBytes, siteImageSlots, siteImageTypes, type SiteImageSlot } from '@feddit-core/schema/site-images';
import type { MessageKey } from '../../../i18n/translate.ts';

// The browser's half of "Logo and favicon" (-site-images.tsx): what it can tell about a file before sending it, and the
// words for every refusal, which are the same whoever refuses. Core's service (settings/site-images.ts) judges what is sent.

/** The reasons a picture is refused, with their words. */
const refusalWords = {
  'site_image.too_large': 'settings.images.refused.tooLarge',
  'site_image.unsupported_type': 'settings.images.refused.type',
  'site_image.favicon_not_png': 'settings.images.refused.faviconType',
  'site_image.invalid': 'settings.images.refused.damaged',
  'site_image.dimensions_too_large': 'settings.images.refused.dimensions',
  'site_image.animated': 'settings.images.refused.animated',
  'site_image.favicon_not_square': 'settings.images.refused.square',
  'site_image.favicon_too_small': 'settings.images.refused.small',
} as const satisfies Record<keyof typeof refusals, MessageKey<'admin'>>;

type SiteImageRefusal = keyof typeof refusalWords;

export const isSiteImageRefusal = (reason: string): reason is SiteImageRefusal => Object.hasOwn(refusalWords, reason);

/** The words for why nothing was saved; anything that is not about the picture (no connection, say) has one line of its own. */
export const refusalKey = (reason: string) => (isSiteImageRefusal(reason) ? refusalWords[reason] : 'settings.images.refused.other');

export const isSiteImageSlot = (name: string | undefined): name is SiteImageSlot => siteImageSlots.some((slot) => slot === name);

/** The types a slot's file picker offers. */
export const typesFor = (slot: SiteImageSlot): readonly string[] => (slot === 'favicon' ? ['image/png'] : siteImageTypes);

/** Why a file would certainly be refused, in the order core checks, so it is not sent; a file the browser has no type for is. */
export function refusedUnsent(slot: SiteImageSlot, file: Pick<File, 'size' | 'type'>): SiteImageRefusal | null {
  if (file.size > siteImageMaxBytes) return 'site_image.too_large';
  if (file.type === '' || typesFor(slot).includes(file.type)) return null;
  return slot === 'favicon' ? 'site_image.favicon_not_png' : 'site_image.unsupported_type';
}
