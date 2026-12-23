import { useState, type ReactNode } from 'react';
import { Avatar, avatarKey } from '@feddit-core/ui/components/avatar';
import { Badge } from '@feddit-core/ui/components/badge';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink, type ButtonLinkVariant } from '@feddit-core/ui/components/button-link';
import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { FactList, type Fact } from '@feddit-core/ui/components/fact-list';
import { BidiText, Handle, handleHost, neutraliseBidi } from '@feddit-core/ui/components/handle';
import { SquarePenIcon } from '@feddit-core/ui/components/icons';
import { Image } from '@feddit-core/ui/components/image';
import { Link } from '@feddit-core/ui/components/link';
import { LinkTabs } from '@feddit-core/ui/components/link-tabs';
import { Notice } from '@feddit-core/ui/components/notice';
import { Prose } from '@feddit-core/ui/components/prose';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { Text } from '@feddit-core/ui/components/text';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { communityPath, createPostPath, moderatorsPath, modlogPath } from '../../../shell/paths.ts';
import { Rail } from '../../../shell/rail.tsx';
import type { CommunityActionProps } from '../../-actions/props.ts';
import { FeedCards, FeedToolbar } from '../../index/-feed/feed-page.tsx';
import { feedHref, resolveFeedSearch, type FeedSearch } from '../../index/-feed/search.ts';
import { ModRailPanel, type ModItem } from '../../modlog/-ui/mod-tools.tsx';
import { blocksHref } from '../../settings/blocks/-tabs.ts';
import { BlockForm } from '../../settings/blocks/-ui/block-form.tsx';
import { removalErrorKey } from '../-errors.ts';
import type { CommunityPageData } from '../-load.ts';
import { communityModLinks } from './actions/moderate.tsx';
import { CommunityMenu, CommunityMenuFallback } from './community-menu.tsx';
import { CommunityStats, JoinControl, ModeratorsPanel, OpenOnHome, RulesPanel } from './details.tsx';
import { HideNsfwForm } from './gate.tsx';
import { RemoveDialog } from './remove.tsx';

// The community page (Commons, the mock's Community.tsx): who the community is and whether you are
// in it (the header, with the way to post and Join), and its posts, one list at every width, sorted and
// with its Top period as the address says. The charter (about, rules, moderators) is the rail; where
// the page is too narrow for the rail, Posts and About are link tabs (?tab=about), so the charter is
// never dropped and both work without script. Counts are local: what this server holds. Join, Leave
// and Cancel are plain form posts to this page (c/-intents.ts); hydrated, they post by fetch and
// reload the loader. A moderator's links (Reports, Edit community, Modlog) are the rail's Moderation
// panel and a site admin's Remove from this site its Admin panel, and where the rail gives way they are
// in the header's More menu (community-menu.tsx).
// Names from other servers are isolated and stripped of directional controls.

// The tools are links and the removal, whose dialog is the page's own, so no form is ever opened.
const noForm = () => {};

/** The look of the header's Create a post, beside Join's. */
const createPostVariant: ButtonLinkVariant = 'outline';

export type CommunityTab = 'posts' | 'about';

export function CommunityPage({
  data,
  search,
  tab = 'posts',
  error,
  removing = false,
  loading,
}: {
  data: CommunityPageData;
  /** The address being shown or loaded, which the sort follows. */
  search: FeedSearch;
  /** Below the rail's width, which tab shows: the posts or the charter. */
  tab?: CommunityTab;
  error?: string | undefined;
  /** The address asks for the removal form in place (?remove=1), as the link to it has it without scripts. */
  removing?: boolean;
  /** While another sort, period or batch loads, the last one's posts give way to this ($handle/route.tsx). */
  loading?: ReactNode;
}) {
  const { t } = useTranslate();
  useRouteHydrated();
  const path = communityPath({ handle: data.handle });
  const here = feedHref(path, resolveFeedSearch(search));
  const actions: CommunityActionProps | null = data.viewer ? { community: data.actor, viewer: data.viewer, back: path } : null;
  const modLinks = actions ? communityModLinks(t, actions) : [];
  const admin = data.viewer?.admin === true;
  const [asking, setAsking] = useState(false);
  const tools: ModItem[] = [
    ...modLinks,
    ...(admin
      ? [{ id: 'remove', label: t('communities', 'remove.action'), variant: 'danger' as const, onAction: () => setAsking(true) }]
      : []),
  ];
  const composeHref = `${createPostPath}?community=${encodeURIComponent(data.handle)}`;
  // A community the viewer blocks takes no new subscription or post from here; one still held can be left.
  const joinable = data.blocked === null || data.follow !== 'none';
  const postable = data.blocked === null && data.canPost;
  const empty = (
    <EmptyState
      title={t('communities', 'page.empty.title')}
      action={
        data.canPost ? (
          <ButtonLink href={composeHref} variant="neutral" size="sm">
            {t('communities', 'page.empty.first')}
          </ButtonLink>
        ) : undefined
      }
    >
      {t('communities', data.remote ? 'page.empty.remote' : 'page.empty.body')}
    </EmptyState>
  );

  return (
    <>
      <main
        className="pb-page cm-page"
        data-state={data.remote ? 'remote' : 'local'}
        data-rail={tab === 'about' ? 'tab' : undefined}
        aria-busy={loading ? true : undefined}
      >
        {data.banner && <Image className="cm-banner" src={data.banner} alt="" radius="md" />}
        <header className="cm-hero">
          <Avatar.Root size="lg" className="cm-icon" aria-hidden="true" colorKey={avatarKey('!', data.actor.handle)}>
            {data.icon && <Avatar.Image src={data.icon} alt="" />}
            <Avatar.Fallback>{data.initial}</Avatar.Fallback>
          </Avatar.Root>
          <div className="cm-id">
            <Text as="h1" variant="title" size="sm" className="cm-name">
              <BidiText text={data.title} />
            </Text>
            {/* A div: it can hold the Hide NSFW form, which a <p> cannot contain. */}
            <Text as="div" size="sm" className="cm-address">
              <Handle prefix="!" handle={data.address} />
              {data.nsfl ? (
                <Badge kind="nsfl">{t('communities', 'page.nsfl')}</Badge>
              ) : (
                data.nsfw && <Badge kind="nsfw">{t('communities', 'page.nsfw')}</Badge>
              )}
              {data.restricted && <Badge kind="restricted">{t('communities', 'page.restricted')}</Badge>}
              {(data.nsfw || data.nsfl) && data.viewer && <HideNsfwForm handle={data.handle} back={path} />}
            </Text>
          </div>
          <div className="cm-actions" data-wide={joinable || postable || undefined}>
            {postable && (
              <ButtonLink href={composeHref} variant={createPostVariant}>
                <SquarePenIcon />
                {t('communities', 'page.startPost')}
              </ButtonLink>
            )}
            {joinable &&
              (data.banned ? (
                <Text size="sm" color="muted">
                  {t('communities', 'error.community.banned')}
                </Text>
              ) : (
                // A refusal belongs to the list it was pressed on.
                <JoinControl path={path} follow={data.follow} signedIn={data.viewer !== null} at={here} />
              ))}
            <CommunityMenu data={data} path={path} tools={tools} />
          </div>
          {actions && <CommunityMenuFallback data={data} path={path} actions={actions} modLinks={modLinks} removing={removing} />}
        </header>
        {error && (
          <Notice tone="danger" role="alert" className="cm-notice">
            {t('communities', removalErrorKey(error))}
          </Notice>
        )}
        {/* Keyed by the list: a refused Unblock's notice belongs to the sort it was pressed on, as Join's. */}
        {data.blocked ? <BlockedNotice key={here} data={data} back={path} /> : <PostingRestricted data={data} />}
        <LinkTabs
          aria-label={t('communities', 'page.tabs')}
          className="cm-tabs"
          size="sm"
          items={[
            { to: here, label: t('communities', 'page.posts'), active: tab === 'posts' },
            { to: `${path}?tab=about`, label: t('communities', 'page.about'), active: tab === 'about' },
          ]}
        />
        <section className="cm-posts" aria-label={t('communities', 'page.posts')}>
          <FeedToolbar path={path} search={search} />
          {loading ?? <FeedCards path={path} data={data.feed} search={search} empty={data.blocked ? null : empty} />}
        </section>
      </main>
      {/* The charter, once: the rail beside a wide page, and where the rail gives way, on the About tab, the
          rail in the page's flow in place of the posts (shell.css, community.css), so an id inside it names one element. */}
      <Rail label={t('communities', 'page.rail', { title: data.title })} className="cm-rail">
        <Charter data={data} moderation={<ModRailPanel items={tools} onOpen={noForm} />} modlog={modLinks.length === 0} />
      </Rail>
      {admin && <RemoveDialog data={data} path={path} open={asking} onClose={() => setAsking(false)} />}
    </>
  );
}

/**
 * The community's charter (the mock's Charter): About this community, with its numbers, its languages and who posts, and
 * a button to it on its own server (for one from another); its own text, however long, as the next section; a moderator's and an admin's tools; its rules
 * (always shown in full: they are content); its moderators (with Manage for an owner or a site admin); and the modlog,
 * unless the viewer's Moderation panel has it already. In the rail, which on a narrower page is the About tab's
 * content.
 */
function Charter({ data, moderation, modlog }: { data: CommunityPageData; moderation: ReactNode; modlog: boolean }) {
  const { t } = useTranslate();
  const facts: Fact[] = [
    ...(data.languages.length > 0
      ? [{ key: 'languages', label: t('communities', 'page.languages'), value: data.languages.join(', ') }]
      : []),
    {
      key: 'posting',
      label: t('communities', 'page.fact.posting'),
      value: t('communities', data.restricted ? 'page.fact.postingStaff' : 'page.fact.postingAnyone'),
    },
  ];
  return (
    <>
      <RailPanel title={t('communities', 'page.aboutTitle')}>
        <CommunityStats stats={data.stats} />
        <FactList size="xs" items={facts} />
        <OpenOnHome remote={data.remote} />
        {data.follow === 'pending' && data.remote && (
          <Text as="p" size="sm" color="muted">
            {t('communities', 'page.pendingNote', { host: data.remote.home })}
          </Text>
        )}
      </RailPanel>
      <RailPanel>
        {data.about ? (
          <Prose className="cm-about" size="sm" html={data.about} />
        ) : (
          <Text as="p" size="sm" color="muted">
            {t('communities', 'page.noAbout')}
          </Text>
        )}
      </RailPanel>
      {moderation}
      <RulesPanel rules={data.rules} />
      <ModeratorsPanel
        moderators={data.moderators}
        action={
          data.canManageModerators ? (
            <ButtonLink href={moderatorsPath(data.handle)} variant="ghost" size="sm">
              {t('communities', 'mods.manage')}
            </ButtonLink>
          ) : undefined
        }
      />
      {modlog && (
        <RailPanel>
          <Text as="p" size="sm" className="cm-modlog">
            <Link href={modlogPath(data.handle)}>{t('communities', 'page.modlog')}</Link>
          </Text>
        </RailPanel>
      )}
    </>
  );
}

/** For a community whose posts the viewer hid: what hides them, with Unblock, or for its instance the way to that block. */
function BlockedNotice({ data, back }: { data: CommunityPageData; back: string }) {
  const { t } = useTranslate();
  if (data.blocked === 'instance')
    return (
      <Notice
        role="status"
        className="cm-notice"
        action={<Link href={blocksHref('instances')}>{t('profiles', 'blocked.unblockInstance')}</Link>}
      >
        {t('communities', 'page.blocked.instance', { host: neutraliseBidi(handleHost(data.address)) })}
      </Notice>
    );
  return (
    <Notice
      role="status"
      className="cm-notice"
      action={
        <BlockForm kind="community" fields={{ intent: 'remove', kind: 'community', target: data.actor.id, back }}>
          <Button type="submit" variant="neutral" size="sm">
            {t('blocks', 'remove')}
          </Button>
        </BlockForm>
      }
    >
      {t('communities', 'page.blocked.actor')}
    </Notice>
  );
}

/** Where only its moderators post, a line that says so to anyone else but a viewer banned from it, whom the header tells. */
function PostingRestricted({ data }: { data: CommunityPageData }) {
  const { t } = useTranslate();
  if (data.banned || data.canPost) return null;
  return (
    <Text as="p" size="sm" color="muted" className="cm-start">
      {t('communities', 'page.newPostRestricted')}
    </Text>
  );
}
