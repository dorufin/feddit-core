import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { handleHost, neutraliseBidi } from '@feddit-core/ui/components/handle';
import { PencilIcon } from '@feddit-core/ui/components/icons';
import { Link } from '@feddit-core/ui/components/link';
import { Notice } from '@feddit-core/ui/components/notice';
import { Prose } from '@feddit-core/ui/components/prose';
import type { ReactNode } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { useRouteHydrated } from '../../../../shell/hydration.ts';
import { userPath } from '../../../../shell/paths.ts';
import { Rail } from '../../../../shell/rail.tsx';
import type { ProfileActionProps } from '../../../-actions/props.ts';
import { ModDialogs, ModRailPanel, profileModForms, useModDialog, type ModForm } from '../../../modlog/-ui/mod-tools.tsx';
import { BlockForm } from '../../../settings/blocks/-ui/block-form.tsx';
import type { ProfileData } from '../-load.ts';
import type { ProfileView } from '../-search.ts';
import { AboutLine, AboutPanel } from './about-panel.tsx';
import { Activity } from './activity.tsx';
import { ModeratesPanel } from './moderates-panel.tsx';
import { ProfileHero } from './profile-hero.tsx';
import { ProfileMenu, ProfileMenuFallback } from './profile-menu.tsx';

/** What the action slots get on another person's page for a signed-in viewer; null on one's own, signed out, or a deleted account. */
function actionProps(data: ProfileData, path: string): ProfileActionProps | null {
  if (!data.viewer || data.state === 'deleted' || data.badges.you) return null;
  return {
    person: data.person,
    viewer: {
      actorId: data.viewer.actorId,
      moderator: data.moderatedCommunities.length > 0 || data.bannedFrom.length > 0,
      admin: data.viewer.admin,
    },
    moderatedCommunities: data.moderatedCommunities,
    bannedFrom: data.bannedFrom,
    back: path,
  };
}

/**
 * The actions at the end of the header's row: one button at most (Edit profile on one's own page, Unblock for a person
 * the viewer blocked), then the More menu.
 */
function Actions({
  data,
  path,
  modForms,
  onOpen,
}: {
  data: ProfileData;
  path: string;
  modForms: readonly ModForm[];
  onOpen: (form: ModForm) => void;
}) {
  const { t } = useTranslate();
  return (
    <>
      {data.badges.you && (
        <ButtonLink href={`${path}/edit`} variant="neutral">
          <PencilIcon />
          {t('profiles', 'actions.edit')}
        </ButtonLink>
      )}
      {data.blocked === 'actor' && (
        <BlockForm kind="person" fields={{ intent: 'remove', kind: 'person', target: data.person.id, back: path }}>
          <Button type="submit" variant="neutral">
            {t('profiles', 'blocked.unblock')}
          </Button>
        </BlockForm>
      )}
      <ProfileMenu data={data} path={path} modForms={modForms} onOpen={onOpen} />
    </>
  );
}

/** The notice that replaces the activity of a person the viewer blocks. Unblock is in the header; an instance's is on its settings page. */
function BlockedNotice({ data }: { data: ProfileData }) {
  const { t } = useTranslate();
  if (data.blocked === 'instance')
    return (
      <Notice role="status" action={<Link href="/settings/blocks?tab=instances">{t('profiles', 'blocked.unblockInstance')}</Link>}>
        {t('profiles', 'blocked.instance', { host: neutraliseBidi(handleHost(data.person.handle)) })}
      </Notice>
    );
  return <Notice role="status">{t('profiles', 'blocked.actor')}</Notice>;
}

/**
 * A profile: the person over their activity in the centre, and in the aside a moderator's tools, About and the
 * communities they moderate. Where the aside gives way (shell.css) the bio is under the name, About is a tab that
 * shows the aside in the page's flow, as a community's does, and the tools are in the header's menu. A deleted
 * account or a block replaces the activity with a notice; a deleted account has no actions and no aside. `search` is
 * the address being shown or loaded, which the tabs and the sort follow, `about` whether it names the About tab; while
 * another tab, sort or page loads, `data` is the last one's and `loading` stands in for the list (route.tsx).
 */
export function ProfilePage({
  data,
  search,
  about,
  loading,
}: {
  data: ProfileData;
  search: ProfileView;
  about: boolean;
  loading?: ReactNode;
}) {
  const { t } = useTranslate();
  useRouteHydrated();
  const path = userPath(data.person);
  const live = data.state === 'live';
  const listed = live && data.blocked === null;
  const props = actionProps(data, path);
  // A moderator's tools, in the aside and (where it gives way) the header's menu, opening dialogs (modlog/-ui/mod-tools.tsx).
  const modForms = props ? profileModForms(t, props) : [];
  const modDialog = useModDialog(modForms);
  return (
    <>
      <main className="pb-page prof" data-rail={listed && about ? 'tab' : undefined} aria-busy={loading ? true : undefined}>
        <ProfileHero
          data={data}
          wide={data.badges.you || data.blocked === 'actor'}
          actions={live && <Actions data={data} path={path} modForms={modForms} onOpen={modDialog.open} />}
        >
          {data.bioHtml && (
            <div className="pb-without-rail">
              <Prose html={data.bioHtml} className="prof-bio" />
            </div>
          )}
          {live && data.blocked && (
            <div className="pb-without-rail">
              <AboutLine data={data} />
            </div>
          )}
          {live && <ProfileMenuFallback data={data} props={props} />}
        </ProfileHero>
        <section className="prof-main" aria-label={t('profiles', 'tabs.label')}>
          {!live ? (
            <Notice role="status">{t('profiles', 'deleted')}</Notice>
          ) : data.blocked ? (
            <BlockedNotice data={data} />
          ) : (
            <Activity data={data} path={path} search={search} about={about} loading={loading} />
          )}
        </section>
      </main>
      {live && (
        <Rail label={t('profiles', 'rail.label')}>
          <AboutPanel data={data} />
          <ModRailPanel items={modForms} onOpen={modDialog.open} />
          <ModeratesPanel moderates={data.moderates} more={data.moderatesMore} />
        </Rail>
      )}
      <ModDialogs forms={modForms} shown={modDialog.shown} onClose={modDialog.close} />
    </>
  );
}
