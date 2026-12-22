import type { ReactNode } from 'react';
import { Avatar } from '@feddit-core/ui/components/avatar';
import { Badge } from '@feddit-core/ui/components/badge';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { FactList, type Fact } from '@feddit-core/ui/components/fact-list';
import { BidiText, Handle, handleHost, neutraliseBidi } from '@feddit-core/ui/components/handle';
import { SquarePenIcon } from '@feddit-core/ui/components/icons';
import { Image } from '@feddit-core/ui/components/image';
import { JoinButton, type JoinState } from '@feddit-core/ui/components/join-button';
import { Link } from '@feddit-core/ui/components/link';
import { LinkTabs } from '@feddit-core/ui/components/link-tabs';
import { Notice } from '@feddit-core/ui/components/notice';
import { Prose } from '@feddit-core/ui/components/prose';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { Text } from '@feddit-core/ui/components/text';
import { useRouter } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { useViewState } from '../../../shell/kept-page.ts';
import { communityPath, createPostPath, moderatorsPath, modlogPath, userPath } from '../../../shell/paths.ts';
import { Rail } from '../../../shell/rail.tsx';
import type { CommunityActionProps } from '../../-actions/props.ts';
import { FeedCards, FeedToolbar } from '../../index/-feed/feed-page.tsx';
import { feedHref, resolveFeedSearch, type FeedSearch } from '../../index/-feed/search.ts';
import { ModRailPanel } from '../../modlog/-ui/mod-tools.tsx';
import { blocksHref } from '../../settings/blocks/-tabs.ts';
import { BlockForm } from '../../settings/blocks/-ui/block-form.tsx';
import { errorKey } from '../-errors.ts';
import type { CommunityPageData } from '../-load.ts';
import { communityModLinks } from './actions/moderate.tsx';
import { CommunityMenu, CommunityMenuFallback } from './community-menu.tsx';
import { HideNsfwForm } from './gate.tsx';

// The community page (Commons, the mock's Community.tsx): who the community is and whether you are
// in it (the header, with Join), a way to post, and its posts, one list at every width, sorted and
// with its Top period as the address says. The charter (about, rules, moderators) is the rail; where
// the page is too narrow for the rail, Posts and About are link tabs (?tab=about), so the charter is
// never dropped and both work without script. Counts are local: what this server holds. Join, Leave
// and Cancel are plain form posts to this page (c/-intents.ts); hydrated, they post by fetch and
// reload the loader. A moderator's links (Reports, Edit community, Modlog) are the rail's Moderation
// panel, and where the rail gives way they are in the header's More menu (community-menu.tsx).
// Names from other servers are isolated and stripped of directional controls.

// The tools are links alone, so no dialog ever opens.
const noDialog = () => {};

export type CommunityTab = 'posts' | 'about';

export function CommunityPage({
  data,
  search,
  tab = 'posts',
  error,
  loading,
}: {
  data: CommunityPageData;
  /** The address being shown or loaded, which the sort follows. */
  search: FeedSearch;
  /** Below the rail's width, which tab shows: the posts or the charter. */
  tab?: CommunityTab;
  error?: string | undefined;
  /** While another sort, period or batch loads, the last one's posts give way to this ($handle/route.tsx). */
  loading?: ReactNode;
}) {
  const { t } = useTranslate();
  useRouteHydrated();
  const path = communityPath({ handle: data.handle });
  const here = feedHref(path, resolveFeedSearch(search));
  const actions: CommunityActionProps | null = data.viewer ? { community: data.actor, viewer: data.viewer, back: path } : null;
  const modLinks = actions ? communityModLinks(t, actions) : [];
  const composeHref = `${createPostPath}?community=${encodeURIComponent(data.handle)}`;
  // A community the viewer blocks takes no new subscription or post from here; one still held can be left.
  const joinable = data.blocked === null || data.follow !== 'none';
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
      {t('communities', data.strip ? 'page.empty.remote' : 'page.empty.body')}
    </EmptyState>
  );

  return (
    <>
      <main
        className="pb-page cm-page"
        data-state={data.strip ? 'remote' : 'local'}
        data-rail={tab === 'about' ? 'tab' : undefined}
        aria-busy={loading ? true : undefined}
      >
        {data.banner && <Image className="cm-banner" src={data.banner} alt="" radius="md" />}
        <header className="cm-hero">
          <Avatar.Root size="lg" className="cm-icon" aria-hidden="true">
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
          <div className="cm-actions" data-wide={joinable || undefined}>
            {joinable && <JoinControl data={data} path={path} at={here} />}
            <CommunityMenu data={data} path={path} modLinks={modLinks} />
          </div>
          {actions && <CommunityMenuFallback data={data} actions={actions} modLinks={modLinks} />}
        </header>
        {error && (
          <Notice tone="danger" role="alert" className="cm-notice">
            {t('communities', errorKey(error))}
          </Notice>
        )}
        {data.strip && (
          <Notice className="cm-strip cm-notice" title={t('communities', 'strip.title')}>
            {t('communities', 'strip.home', { host: data.strip.home })} · {data.strip.refreshed}
            {data.strip.open && (
              <>
                {' · '}
                <Link href={data.strip.open} rel="noopener noreferrer nofollow">
                  {t('communities', 'strip.open', { host: data.strip.home })}
                </Link>
              </>
            )}
          </Notice>
        )}
        {/* Keyed by the list: a refused Unblock's notice belongs to the sort it was pressed on, as Join's. */}
        {data.blocked ? <BlockedNotice key={here} data={data} back={path} /> : <StartPost data={data} href={composeHref} />}
        <LinkTabs
          aria-label={t('communities', 'page.tabs')}
          className="cm-tabs"
          size="sm"
          items={[
            { to: here, label: t('communities', 'page.posts'), active: tab === 'posts' },
            { to: `${path}?tab=about`, label: t('communities', 'page.about'), active: tab === 'about' },
          ]}
        />
        <section className="cm-posts" aria-labelledby="cm-posts-title">
          <FeedToolbar path={path} search={search}>
            <Text as="h2" id="cm-posts-title" variant="label" size="md" className="cm-posts-title">
              {t('communities', 'page.posts')}
            </Text>
          </FeedToolbar>
          {loading ?? <FeedCards path={path} data={data.feed} search={search} empty={data.blocked ? null : empty} />}
        </section>
      </main>
      {/* The charter, once: the rail beside a wide page, and where the rail gives way, on the About tab, the
          rail in the page's flow in place of the posts (shell.css, community.css), so an id inside it names one element. */}
      <Rail label={t('communities', 'page.rail', { title: data.title })} className="cm-rail">
        <Charter data={data} moderation={<ModRailPanel items={modLinks} onOpen={noDialog} />} modlog={modLinks.length === 0} />
      </Rail>
    </>
  );
}

/**
 * The community's charter (the mock's Charter): About this community, with its numbers as this server holds them,
 * where it lives, its languages and who posts, then its own text, however long; a moderator's tools; its rules (always
 * shown in full: they are content); its moderators (with Manage for an owner or a site admin); and the modlog, unless the viewer's
 * Moderation panel has it already. In the rail, which on a narrower page is the About tab's content.
 */
function Charter({ data, moderation, modlog }: { data: CommunityPageData; moderation: ReactNode; modlog: boolean }) {
  const { t } = useTranslate();
  const facts: Fact[] = [
    {
      key: 'home',
      label: t('communities', 'page.fact.home'),
      value: data.strip ? data.strip.home : t('communities', 'page.fact.homeHere'),
    },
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
        <FactList
          layout="stats"
          items={[
            { key: 'subscribers', ...data.stats.subscribers },
            { key: 'posts', ...data.stats.posts },
            { key: 'created', ...data.stats.created },
          ]}
        />
        <FactList size="xs" items={facts} />
        {data.about ? (
          <Prose className="cm-about" size="sm" html={data.about} />
        ) : (
          <Text as="p" size="sm" color="muted">
            {t('communities', 'page.noAbout')}
          </Text>
        )}
        {data.follow === 'pending' && data.strip && (
          <Text as="p" size="sm" color="muted">
            {t('communities', 'page.pendingNote', { host: data.strip.home })}
          </Text>
        )}
      </RailPanel>
      {moderation}
      <RailPanel title={t('communities', 'page.rules')}>
        {data.rules.length === 0 ? (
          <Text as="p" size="sm" color="muted">
            {t('communities', 'page.noRules')}
          </Text>
        ) : (
          <ol className="cm-rules">
            {data.rules.map((rule, index) => (
              <li key={index}>
                {rule.html ? (
                  <>
                    <Text as="p" variant="label" size="sm">
                      {rule.title}
                    </Text>
                    <Prose className="cm-rule-body" size="sm" html={rule.html} />
                  </>
                ) : (
                  <Text as="p" size="sm">
                    {rule.title}
                  </Text>
                )}
              </li>
            ))}
          </ol>
        )}
      </RailPanel>
      <RailPanel
        title={t('communities', 'page.moderators')}
        action={
          data.canManageModerators ? (
            <ButtonLink href={moderatorsPath(data.handle)} variant="ghost" size="sm">
              {t('communities', 'mods.manage')}
            </ButtonLink>
          ) : undefined
        }
      >
        {data.moderators.length === 0 ? (
          <Text as="p" size="sm" color="muted">
            {t('communities', 'page.noModerators')}
          </Text>
        ) : (
          <ul className="cm-mods">
            {data.moderators.map((moderator) => (
              <li key={moderator.handle}>
                {/* As a feed row's author: the decorative avatar inside the handle's link, which the handle names. */}
                <Link href={userPath({ handle: moderator.handle })} className="cm-mod pb-link-quiet">
                  <Avatar.Root size="sm" aria-hidden="true">
                    <Avatar.Fallback>{moderator.initial}</Avatar.Fallback>
                  </Avatar.Root>
                  <Text size="sm">
                    <Handle prefix="@" handle={moderator.handle} />
                  </Text>
                </Link>
                <Text size="xs" color="muted" className="cm-mod__note">
                  {moderator.role}, {moderator.note}
                </Text>
              </li>
            ))}
          </ul>
        )}
      </RailPanel>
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

const joinState = (follow: CommunityPageData['follow']): JoinState =>
  follow === 'accepted' ? 'joined' : follow === 'pending' ? 'pending' : 'none';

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

/** Join, Joined (leave) or Pending (cancel), or what a banned viewer is told. A refusal belongs to the list `at`. */
function JoinControl({ data, path, at }: { data: CommunityPageData; path: string; at: string }) {
  const { t } = useTranslate();
  const router = useRouter();
  const [failure, setFailure] = useViewState<string | null>(at, null);
  const [busy, setBusy] = useState(false);
  if (data.banned)
    return (
      <Text size="sm" color="muted">
        {t('communities', 'error.community.banned')}
      </Text>
    );
  const state = joinState(data.follow);
  const intent = state === 'none' ? 'follow' : 'unfollow';

  // Hydrated and signed in, the form posts by fetch and reloads the page's data instead of navigating.
  async function submit(event: FormEvent<HTMLFormElement>) {
    if (!data.viewer) return;
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch(path, {
        method: 'POST',
        body: new URLSearchParams({ intent }),
        headers: { accept: 'application/json' },
      });
      const answer = (await response.json()) as { ok?: boolean; error?: string };
      setFailure(answer.ok ? null : (answer.error ?? 'generic'));
      await router.invalidate();
    } catch {
      setFailure('generic');
    } finally {
      setBusy(false);
    }
  }

  // No redirect field: a post to /c/<handle> comes back to this same page by default (c/-intents.ts).
  return (
    <form method="post" action={path} onSubmit={(event) => void submit(event)} className="cm-join">
      <input type="hidden" name="intent" value={intent} />
      <JoinButton
        state={state}
        busy={busy}
        labels={{
          join: t('communities', 'page.join'),
          joined: t('communities', 'page.joined'),
          leave: t('communities', 'page.leave'),
          pending: t('communities', 'page.pending'),
          cancel: t('communities', 'page.cancelPending'),
        }}
        error={failure ? t('communities', errorKey(failure)) : undefined}
      />
    </form>
  );
}

/**
 * The way to post here (the mock's StartPost): a link to the composer with this community chosen, or,
 * where only its moderators post, a line that says so. Nothing for a viewer banned from it.
 */
function StartPost({ data, href }: { data: CommunityPageData; href: string }) {
  const { t } = useTranslate();
  if (data.banned) return null;
  if (!data.canPost)
    return (
      <Text as="p" size="sm" color="muted" className="cm-start cm-start--off">
        {t('communities', 'page.newPostRestricted')}
      </Text>
    );
  return (
    <div className="cm-start">
      <ButtonLink href={href} variant="neutral" className="cm-start__link">
        <SquarePenIcon />
        {t('communities', 'page.startPost')}
      </ButtonLink>
    </div>
  );
}
