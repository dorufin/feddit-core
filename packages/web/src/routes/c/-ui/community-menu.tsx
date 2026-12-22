import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useState } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { PageMenu } from '../../-actions/page-menu.tsx';
import type { CommunityActionProps } from '../../-actions/props.ts';
import type { ModLink } from '../../modlog/-ui/mod-tools.tsx';
import type { CommunityPageData } from '../-load.ts';
import { CommunityBlock } from './actions/block.tsx';
import { CommunityReport } from './actions/report.tsx';
import { RemoveDialog, RemoveInPlace } from './remove.tsx';

/**
 * The header's More menu (PageMenu): Copy link, Report, Block community, where the aside gives way a moderator's links,
 * and for a site admin Remove from this site, which asks first.
 */
export function CommunityMenu({ data, path, modLinks }: { data: CommunityPageData; path: string; modLinks: readonly ModLink[] }) {
  const { t } = useTranslate();
  const [removing, setRemoving] = useState(false);
  const admin = data.viewer?.admin === true;
  return (
    <>
      <PageMenu
        kind="community"
        actor={data.actor}
        path={path}
        list={t('communities', 'page.actions')}
        blocked={data.blocked !== null}
        tools={modLinks}
        sections={
          admin
            ? [
                {
                  id: 'site',
                  title: t('communities', 'remove.section'),
                  items: [{ id: 'remove', label: t('communities', 'remove.action'), variant: 'danger', onAction: () => setRemoving(true) }],
                },
              ]
            : []
        }
      />
      {admin && <RemoveDialog data={data} path={path} open={removing} onClose={() => setRemoving(false)} />}
    </>
  );
}

/**
 * The menu's choices as plain forms and links under the header, for a browser without scripts, with a moderator's
 * links where the aside that holds them gives way and a site admin's removal form. Hidden whenever scripts run (community.css) and gone once the page
 * has hydrated.
 */
export function CommunityMenuFallback({
  data,
  path,
  actions,
  modLinks,
  removing,
}: {
  data: CommunityPageData;
  path: string;
  actions: CommunityActionProps;
  modLinks: readonly ModLink[];
  /** The removal form is open, as its own link asks for it. */
  removing: boolean;
}) {
  const hydrated = useHydrated();
  if (hydrated) return null;
  return (
    <div className="cm-fallback">
      <CommunityReport {...actions} />
      {data.blocked === null && <CommunityBlock {...actions} />}
      {modLinks.length > 0 && (
        <div className="pb-without-rail" data-testid="community-moderate">
          {modLinks.map((link) => (
            <ButtonLink key={link.id} href={link.href} variant="neutral">
              {link.label}
            </ButtonLink>
          ))}
        </div>
      )}
      {actions.viewer.admin && <RemoveInPlace data={data} path={path} open={removing} />}
    </div>
  );
}
