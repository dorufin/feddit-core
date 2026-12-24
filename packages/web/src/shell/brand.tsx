import { BrandByScheme, BrandIcon, BrandLockup, BrandLogo } from '@feddit-core/ui/brand/brand';
import { Link } from '@feddit-core/ui/components/link';
import { Text } from '@feddit-core/ui/components/text';
import { servedBrandPack } from './brand-head.ts';
import type { ShellData } from './data.ts';

type BrandData = Pick<ShellData, 'siteName' | 'brand' | 'siteImages'>;

/**
 * The site's brand, linking home and named by the site's name: in the desktop header (`pb-brand`, which
 * e2e/support/site-name.ts reads, so only the header has it), in the phone's top bar (`pb-bar-brand`) and at the top
 * of the phone's drawer (`pb-drawer-brand`).
 */
export function Brand({ shell, className }: { shell: BrandData; className: 'pb-brand' | 'pb-bar-brand' | 'pb-drawer-brand' }) {
  return (
    <Link className={`${className} pb-link-quiet`} href="/" aria-label={shell.siteName}>
      {className === 'pb-bar-brand' ? <BarBrand shell={shell} /> : <FullBrand shell={shell} />}
    </Link>
  );
}

/** The site's logo, in dark its dark one if it has one; Feddit's logo in a scheme that has neither. */
function FullBrand({ shell: { siteName, brand, siteImages } }: { shell: BrandData }) {
  const { logo, logoDark } = siteImages ?? {};
  const usual = logo ? <BrandLogo picture={logo} /> : <BrandLockup pack={servedBrandPack(brand)} siteName={siteName} withText />;
  return logoDark ? <BrandByScheme light={usual} dark={<BrandLogo picture={logoDark} />} /> : usual;
}

/**
 * What the phone's top bar has room for: the favicon, else the site's name where it has a logo, else Feddit's mark. The
 * name is the link's own child: shell.css and post.css make room for one by `.pb-bar-brand > .muxui-text`.
 */
function BarBrand({ shell: { siteName, brand, siteImages } }: { shell: BrandData }) {
  if (siteImages?.favicon) return <BrandIcon picture={siteImages.favicon} />;
  if (siteImages?.logo || siteImages?.logoDark)
    return (
      <Text variant="title" size="sm" truncate>
        {siteName}
      </Text>
    );
  return <BrandLockup pack={servedBrandPack(brand)} siteName={siteName} withText={false} />;
}
