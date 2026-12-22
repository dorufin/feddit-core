import { profileSorts, profileTabs } from '@feddit-core/core/profiles/input';
import { CommentRow } from '@feddit-core/ui/components/comment-row';
import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { FeedRowActions } from '@feddit-core/ui/components/feed-row-actions';
import { LinkTabs } from '@feddit-core/ui/components/link-tabs';
import { Pager } from '@feddit-core/ui/components/pager';
import type { Density } from '@feddit-core/ui/components/post-row';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import type { ReactNode } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { usePostCardLabels } from '../../../../shell/labels.ts';
import { commentPath, communityPath, postPath, userPath } from '../../../../shell/paths.ts';
import { usePrefs } from '../../../../shell/prefs.tsx';
import { ListMenus } from '../../../../shell/sort-switch.tsx';
import type { ContentActionProps, SlotViewer } from '../../../-actions/props.ts';
import { FeedRow, useVoteFailedToast } from '../../../index/-feed/feed-row.tsx';
import { useReportBlock, useRowShare } from '../../../index/-feed/row-menu.ts';
import { acknowledgeVote } from '../../../index/-feed/votes.ts';
import { CommentBlock } from '../../../post/$id/comments/-ui/actions/block.tsx';
import { CommentModerate } from '../../../post/$id/comments/-ui/actions/moderate.tsx';
import { CommentReport } from '../../../post/$id/comments/-ui/actions/report.tsx';
import { useRowMod } from '../../../post/$id/comments/-ui/row-mod.tsx';
import { voteOnComment } from '../../../post/$id/comments/-ui/vote.ts';
import type { ProfileData, ProfileEntry } from '../-load.ts';
import { profileHref, type ProfileView } from '../-search.ts';

type Comment = Extract<ProfileEntry, { kind: 'comment' }>;

/** What a comment row's action slots get, or null for a reader who is signed out. */
function slotOf({ view, community }: Comment, data: ProfileData, path: string): ContentActionProps | null {
  const viewer: SlotViewer | null = data.viewer && {
    actorId: data.viewer.actorId,
    moderator: data.moderatedCommunities.some((moderated) => moderated.id === community.id),
    admin: data.viewer.admin,
  };
  return (
    viewer && {
      target: { kind: 'comment', id: view.id },
      author: data.person,
      community,
      removed: false,
      deleted: false,
      viewer,
      back: `${path}#comment-${view.id}`,
    }
  );
}

/**
 * A comment in the list: CommentRow with the thread's vote, Reply to the comment's own page, and a post row's Share
 * and menu (Copy link, Report, Block), whose Mod tools are a thread row's (row-mod.tsx). Without scripts Report, Block
 * and the moderator's forms are in place under the row. The author's own Edit and Delete are not here: they open in
 * the thread, on the comment's page.
 */
function ProfileComment({
  entry,
  data,
  path,
  density,
  mod,
  voteFailed,
}: {
  entry: Comment;
  data: ProfileData;
  path: string;
  density: Density;
  mod: ReturnType<typeof useRowMod>;
  voteFailed: () => void;
}) {
  const { t, locale } = useTranslate();
  const { vote, badges, share: shareLabel } = usePostCardLabels();
  const hydrated = useHydrated();
  const { view, post, community, replyTo } = entry;
  const slot = slotOf(entry, data, path);
  const href = commentPath(post.id, view.id);
  const { status, copy, share, shareInMenu } = useRowShare(href, post.title, density);
  const more = useReportBlock(
    { target: { kind: 'comment', id: view.id }, author: data.person, removed: false, deleted: false },
    `${path}#comment-${view.id}`,
  );
  return (
    <li id={`comment-${view.id}`}>
      <CommentRow
        comment={view}
        excerpt={entry.excerpt}
        community={community}
        post={post}
        replyTo={replyTo}
        hrefs={{ comment: href, post: postPath(post.id), community: communityPath(community), replyTo: replyTo && userPath(replyTo) }}
        density={density}
        labels={{
          vote,
          badges,
          repliedTo: t('profiles', 'comment.repliedTo'),
          commented: t('profiles', 'comment.commented'),
          reply: t('profiles', 'comment.reply'),
          share: shareLabel,
        }}
        locale={locale}
        communityAvatarSrc={entry.communityAvatarSrc}
        communityInitial={entry.communityInitial}
        onVote={async (value) => {
          try {
            await voteOnComment(view.id, value);
          } catch (error) {
            voteFailed();
            throw error;
          }
        }}
        voteDisabled={!data.viewer}
        onShare={share}
        corner={
          <>
            <FeedRowActions
              labels={{
                more: t('profiles', 'comment.more', { title: post.title }),
                list: t('comments', 'action.menu'),
                copy: t('feeds', 'row.copy'),
              }}
              onCopy={copy}
              status={status}
              disabled={!hydrated}
              share={shareInMenu ? { label: shareLabel, run: share } : undefined}
              report={more.report}
              block={more.block}
              sections={slot ? [mod.sectionOf(slot)] : []}
              busy={more.busy}
            />
            {more.dialog}
          </>
        }
        // Against the loader's clock, so the server and the browser print the same age.
        now={new Date(data.now)}
      />
      {slot && !hydrated && (
        <div className="prof-fallback prof-fallback--row">
          <CommentReport {...slot} />
          <CommentBlock {...slot} />
          <CommentModerate {...slot} />
        </div>
      )}
    </li>
  );
}

/**
 * The tabs with the Sort and View menus at the end of their row (under them on a phone), then the list and its page
 * links. The tabs and the sort follow `search`, the address being shown or loaded; `loading` stands in for the list
 * and its page links while the next ones load (route.tsx). About is a tab only where the aside gives way: the tabs
 * are drawn with and without it, and shell.css shows one. On it (`about`) the aside comes back in place of the menus
 * and the list, which stay in the page for a window wide enough for both (profile.css).
 */
export function Activity({
  data,
  path,
  search,
  about,
  loading,
}: {
  data: ProfileData;
  path: string;
  search: ProfileView;
  about: boolean;
  loading?: ReactNode;
}) {
  const { t } = useTranslate();
  const { prefs } = usePrefs();
  const hydrated = useHydrated();
  const voteFailed = useVoteFailedToast();
  const here = { tab: data.tab, sort: data.sort };
  const listPath = profileHref(path, here);
  // Where a row's form comes back to: the page of the list the row is on.
  const pagePath = profileHref(path, { ...here, after: data.after ?? undefined });
  const mod = useRowMod();
  const modEntry = data.entries.find((entry): entry is Comment => entry.kind === 'comment' && entry.view.id === mod.target);
  const tabs = (withAbout: boolean) => (
    <LinkTabs
      aria-label={t('profiles', 'tabs.label')}
      items={[...profileTabs, ...(withAbout ? (['about'] as const) : [])].map((tab) => ({
        to: profileHref(path, { tab, sort: search.sort }),
        active: tab === (withAbout && about ? 'about' : search.tab),
        label: t('profiles', `tab.${tab}`),
      }))}
    />
  );
  return (
    <>
      <div className="prof-tabs">
        <div className="pb-with-rail">{tabs(false)}</div>
        <div className="pb-without-rail">{tabs(true)}</div>
        <ListMenus list={{ sorts: profileSorts, sort: search.sort, href: (sort) => profileHref(path, { tab: search.tab, sort }) }} />
      </div>
      <div className="prof-activity">
        {loading ?? (
          <>
            {data.entries.length === 0 ? (
              <EmptyState title={t('profiles', `empty.${data.tab}`)} />
            ) : (
              <ul className="prof-list pb-rows" aria-label={t('profiles', 'list.posts')}>
                {data.entries.map((entry) =>
                  entry.kind === 'post' ? (
                    <li key={entry.item.post.id}>
                      <FeedRow
                        row={{ ...entry.item, now: data.now }}
                        density={prefs.density}
                        signedIn={data.viewer !== null}
                        actions
                        hydrated={hydrated}
                        voteFailed={voteFailed}
                        voted={acknowledgeVote}
                        hideAuthor
                      />
                    </li>
                  ) : (
                    <ProfileComment
                      key={entry.view.id}
                      entry={entry}
                      data={data}
                      path={pagePath}
                      density={prefs.density}
                      mod={mod}
                      voteFailed={voteFailed}
                    />
                  ),
                )}
              </ul>
            )}
            <Pager
              aria-label={t('profiles', 'pages.label')}
              first={data.after ? { href: listPath, label: t('profiles', 'pages.first') } : undefined}
              next={data.next ? { href: profileHref(path, { ...here, after: data.next }), label: t('profiles', 'pages.next') } : undefined}
            />
          </>
        )}
      </div>
      {mod.dialogs(modEntry ? slotOf(modEntry, data, pagePath) : null)}
    </>
  );
}
