import { SiteBanner, type SiteBannerContent } from './site-banner.tsx';

export interface BannerPreviewProps {
  banner: SiteBannerContent;
  /** The banner's region name: "Preview". */
  label: string;
  dismissLabel: string;
}

/**
 * The admin form's preview of the site banner (Commons), in the theme and scheme the page has. A picture only: nothing
 * in it can be focused or pressed. It changes at once as the draft does, never through a colour transition (Mux's
 * reduced-motion scope).
 */
export function BannerPreview({ banner, label, dismissLabel }: BannerPreviewProps) {
  return (
    <div className="pb-banner-preview" data-muxui-motion="reduced" inert>
      <SiteBanner banner={banner} label={label} dismissLabel={dismissLabel} />
    </div>
  );
}
