import type { ThreadFacts } from '@feddit-core/core/posts/facts';
import type { ActorRef, PostView } from '@feddit-core/schema/views';
import { AuthorLink, type ResolvedAvatar } from '@feddit-core/ui/components/author-link';
import { Avatar, avatarKey } from '@feddit-core/ui/components/avatar';
import { shownEdit } from '@feddit-core/ui/components/edited.ts';
import { FactList, type Fact } from '@feddit-core/ui/components/fact-list';
import { BidiText, Handle } from '@feddit-core/ui/components/handle';
import { Link } from '@feddit-core/ui/components/link';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { Text } from '@feddit-core/ui/components/text';
import { Time } from '@feddit-core/ui/components/time';
import { useId, type ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { communityPath, userPath } from '../../../shell/paths.ts';
import { Rail } from '../../../shell/rail.tsx';
import { RailInfo } from '../../../shell/rail-info.tsx';
import { CommunityStats, JoinControl, ModeratorsPanel, OpenOnHome, RulesPanel } from '../../c/-ui/details.tsx';
import type { PostCommunity } from '../-community.ts';

type Named = Pick<ActorRef, 'handle'> & Partial<Pick<ActorRef, 'name' | 'displayName'>>;

interface AsideProps {
  /** What it shows of the post: the comment page passes these alone. */
  post: Pick<PostView, 'author' | 'publishedAt' | 'editedAt'>;
  /** The author's avatar as the loader resolved it; null for one withheld from this reader. */
  authorAvatar: ResolvedAvatar | null;
  community: PostCommunity;
  /** A deleted post, or one removed to a reader who does not moderate: its community stays, In this thread does not. */
  withheld: boolean;
  facts: ThreadFacts | null;
  /** This page, where Join's answer lands without scripts and after signing in. */
  back: string;
}

/**
 * The post's right rail: the community it is in, a moderator's and an admin's tools (`moderation`, modlog/-ui/mod-tools.tsx), the
 * thread's facts, then the community's rules and moderators, each as the community's own page draws it
 * (c/-ui/details.tsx). A comment's page (permalink-page.tsx) draws the same rail, its tools the comment's.
 */
export function PostAside({ moderation, ...aside }: AsideProps & { moderation?: ReactNode }) {
  const { t } = useTranslate();
  return (
    <Rail label={t('posts', 'rail.label')} className="cm-rail">
      <Sections {...aside} moderation={moderation} />
    </Rail>
  );
}

/** The view header's info button where the rail gives way: the rail's sections but Moderation and Admin, since the action row has Mod tools there. */
export function PostInfo(aside: AsideProps) {
  const { t } = useTranslate();
  return (
    <RailInfo label={t('posts', 'rail.label')} className="cm-rail">
      <Sections {...aside} idPrefix="info-" />
    </RailInfo>
  );
}

function Sections({
  post,
  authorAvatar,
  community,
  withheld,
  facts,
  back,
  moderation,
  idPrefix,
}: AsideProps & { moderation?: ReactNode; idPrefix?: string }) {
  return (
    <>
      <CommunityPanel community={community} back={back} />
      {moderation}
      {!withheld && <ThreadPanel post={post} authorAvatar={authorAvatar} facts={facts} />}
      {!community.blocked && (
        <>
          {community.rules.length > 0 && <RulesPanel rules={community.rules} idPrefix={idPrefix} />}
          {community.moderators.length > 0 && <ModeratorsPanel moderators={community.moderators} />}
        </>
      )}
    </>
  );
}

/**
 * The community the post is in: its picture or initial, its name over its address, Join beside both, then its description, its numbers and, for one from another server, the way there. One the viewer blocks is its
 * name and handle alone, and one they are banned from has no Join.
 */
function CommunityPanel({ community, back }: { community: PostCommunity; back: string }) {
  const headingId = useId();
  const { actor } = community;
  if (community.blocked) return <CommunityName community={actor} />;
  const { icon, initial, about, follow, signedIn, stats, remote } = community;
  const path = communityPath(actor);
  return (
    <RailPanel labelledBy={headingId}>
      <div className="post-community">
        <Link href={path} className="pb-link-quiet post-community__link">
          <Avatar.Root size="lg" aria-hidden="true" colorKey={avatarKey('!', actor.handle)}>
            {icon && <Avatar.Image src={icon} alt="" />}
            <Avatar.Fallback>{initial}</Avatar.Fallback>
          </Avatar.Root>
          <CommunityText community={actor} headingId={headingId} />
        </Link>
        {follow !== null && <JoinControl path={path} follow={follow} signedIn={signedIn} at={path} back={back} size="sm" />}
      </div>
      {about && (
        <Text as="p" size="sm" className="post-community__about">
          <BidiText text={about} />
        </Text>
      )}
      <CommunityStats stats={stats} />
      <OpenOnHome remote={remote} />
    </RailPanel>
  );
}

/** A community's name over its handle, the section's heading; the NSFW gate has its handle alone. */
function CommunityText({ community, headingId }: { community: Named; headingId: string }) {
  const handle = <Handle prefix="!" handle={community.handle} />;
  // As its own page names it (c/-details.ts): without a display name, by its short name.
  const title = community.displayName || community.name;
  return title ? (
    <>
      <Text as="h2" id={headingId} variant="label" size="md" className="post-community__name">
        <BidiText text={title} />
      </Text>
      <Text size="sm" color="muted" className="post-community__handle">
        {handle}
      </Text>
    </>
  ) : (
    <Text as="h2" id={headingId} variant="label" size="sm" className="post-community__name">
      {handle}
    </Text>
  );
}

/** A community's name and handle alone, as a section. */
function CommunityName({ community }: { community: Named }) {
  const headingId = useId();
  return (
    <RailPanel labelledBy={headingId}>
      <Link className="pb-link-quiet post-community__alone" href={communityPath(community)}>
        <CommunityText community={community} headingId={headingId} />
      </Link>
    </RailPanel>
  );
}

/** The thread's facts: who started it, as the byline names them, when it was posted and edited (but for a quick fix, edited.ts), and when it last moved ("Unknown" where this server cannot say). */
export function ThreadPanel({ post, authorAvatar, facts }: Pick<AsideProps, 'post' | 'authorAvatar' | 'facts'>) {
  const { t, locale } = useTranslate();
  // To the minute: the meta line gives only the age, as a feed row's does (its exact time only in a title a pointer reaches).
  const time = (iso: string) => <Time iso={iso} locale={locale} format="date-time" />;
  const editedAt = shownEdit(post);
  const items: Fact[] = [
    ...(authorAvatar
      ? [
          {
            key: 'author',
            label: t('posts', 'rail.startedBy'),
            value: <AuthorLink author={post.author} href={userPath(post.author)} avatar={authorAvatar} />,
          },
        ]
      : []),
    { key: 'posted', label: t('posts', 'rail.posted'), value: time(post.publishedAt) },
    ...(editedAt ? [{ key: 'edited', label: t('posts', 'rail.edited'), value: time(editedAt) }] : []),
    ...(facts
      ? [
          {
            key: 'activity',
            label: t('facts', 'thread.lastActivity'),
            value: facts.lastActivityAt ? <Time iso={facts.lastActivityAt} locale={locale} /> : t('facts', 'unknown'),
          },
        ]
      : []),
  ];
  return (
    <RailPanel title={t('posts', 'rail.thread')}>
      <FactList size="xs" items={items} />
    </RailPanel>
  );
}

/**
 * The rail beside the NSFW gate on a post's page: the community's handle, which the gate names already (its
 * forms post to that community), and nothing else. The post's loading host draws a rail, so with this the
 * gate keeps the columns it loaded in, and the centre does not move when the gate arrives.
 */
export function GateRail({ handle }: { handle: string }) {
  const { t } = useTranslate();
  return (
    <Rail label={t('posts', 'rail.label')} className="cm-rail">
      <CommunityName community={{ handle }} />
    </Rail>
  );
}
