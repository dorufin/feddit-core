import type { ReactNode } from 'react';
import { MarkIcon } from '../components/icons.tsx';
import { Image } from '../components/image.tsx';
import { Text } from '../components/text.tsx';
import type { BrandPack } from './pack.ts';

/**
 * A pack's mark and, with `withText` (the desktop header; the phone bar shows the mark alone), its wordmark
 * beside it, or the site's name where the name does not contain the wordmark, so the link's name, the site
 * name, always holds the word it shows (label in name). Hidden from assistive technology: the link around it
 * is named by the site name.
 */
export function BrandLockup({ pack, siteName, withText }: { pack: BrandPack; siteName: string; withText: boolean }) {
  const named = siteName.toLowerCase().includes(pack.wordmark.toLowerCase());
  return (
    <span className="pb-brand-lockup" aria-hidden="true">
      <MarkIcon mark={pack.mark} className="pb-brand-lockup__mark" />
      {withText &&
        (named ? (
          <Text className="pb-brand-lockup__wordmark">{pack.wordmark}</Text>
        ) : (
          <Text className="pb-brand-lockup__name" variant="title" size="sm" truncate>
            {siteName}
          </Text>
        ))}
    </span>
  );
}

/** A picture of the site's own: its address and its size in pixels. */
export type BrandPicture = { src: string; width: number; height: number };

/** The size a logo is drawn at: at most 32px high and 200px wide, in proportion, never above its own size. */
export function logoSize({ width, height }: BrandPicture) {
  const scale = Math.min(1, 32 / height, 200 / width);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * The site's own logo, its space kept from its size before it loads. Decorative: the link around it is named by the
 * site name. Lazy, so a logo that is not shown (the other scheme's, the desktop header's on a phone) is not fetched.
 */
export function BrandLogo({ picture }: { picture: BrandPicture }) {
  return <Image loading="lazy" src={picture.src} alt="" {...logoSize(picture)} fit="contain" />;
}

/** The site's own favicon, which is square, at 32px for the phone's top bar. Decorative and lazy, as BrandLogo. */
export function BrandIcon({ picture }: { picture: BrandPicture }) {
  return <Image loading="lazy" src={picture.src} alt="" width={32} height={32} fit="contain" className="pb-brand-icon" />;
}

/**
 * One brand for light and another for dark. Both are in the page and CSS shows the one for the scheme on <html>, which
 * is set before the first paint, so the right one shows from the start and follows a change with no render.
 */
export function BrandByScheme({ light, dark }: { light: ReactNode; dark: ReactNode }) {
  return (
    <>
      <span className="pb-brand-scheme" data-for="light">
        {light}
      </span>
      <span className="pb-brand-scheme" data-for="dark">
        {dark}
      </span>
    </>
  );
}
