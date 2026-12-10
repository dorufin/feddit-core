import { Button } from '@feddit-core/ui/components/button';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { RecentPosts } from '@feddit-core/ui/components/recent-posts';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { translatePlural } from '../../../i18n/translate.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { postPath } from '../../../shell/paths.ts';
import { clearRecent, pruneRecent, recentKey, subscribeRecent } from '../../../shell/recent-posts.ts';
import { loadRecentPosts, type RecentPost } from './recent.ts';

// The feeds' Recent posts tile, loaded only once the browser holds a list (feed-page.tsx: RecentPostsTile). The
// rail's copy and the info panel's are one tile: they share the rows read here (one request for both), and
// Clear empties the list both draw.

type Answer = { viewer: string; asked: ReadonlySet<string>; posts: ReadonlyMap<string, RecentPost>; now: string };

let answer: Answer | null = null;
let asking: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/**
 * Reads `ids` for `viewer` fresh, once at a time for the same list. Only an answer prunes the list (the ids it
 * left out), and one that lands after the list was cleared, or for another viewer, prunes nothing it was not asked.
 * A failed or aborted read changes nothing.
 */
async function read(viewer: string, ids: readonly string[]) {
  const key = `${viewer}:${ids.join(',')}`;
  if (asking === key) return;
  asking = key;
  try {
    const { posts, now } = await loadRecentPosts({ data: { ids: [...ids] } });
    if (asking !== key) return;
    pruneRecent(
      viewer,
      ids,
      posts.map(({ id }) => id),
    );
    answer = { viewer, asked: new Set(ids), posts: new Map(posts.map((post) => [post.id, post])), now };
    for (const listener of listeners) listener();
  } catch {
    // Kept as it was; the next visit to a feed asks again.
  } finally {
    if (asking === key) asking = null;
  }
}

/**
 * The tile, for `viewer`. `reads`: this copy reads the rows when it mounts (the rail's, mounted with the page
 * whether or not it shows); the info panel's draws what that read. Nothing shows until rows have arrived, and
 * nothing once none is left.
 */
export default function RecentPostsPanel({ viewer, reads }: { viewer: string; reads: boolean }) {
  const { t, locale } = useTranslate();
  const key = useSyncExternalStore(
    subscribeRecent,
    () => recentKey(viewer),
    () => '',
  );
  const ids = useMemo(() => (key ? key.split(',') : []), [key]);
  const latest = useSyncExternalStore(
    subscribe,
    () => answer,
    () => null,
  );
  const known = latest?.viewer === viewer ? latest : null;

  // Once per page, and again for a post opened since that the last answer was not asked about.
  const fresh = useRef(true);
  useEffect(() => {
    if (!reads || ids.length === 0) return;
    if (fresh.current || ids.some((id) => !known?.asked.has(id))) void read(viewer, ids);
    fresh.current = false;
  }, [reads, viewer, ids, known]);

  const posts = ids.flatMap((id) => {
    const post = known?.posts.get(id);
    return post ? [{ ...post, href: postPath(post.id) }] : [];
  });
  if (!known || posts.length === 0) return null;
  return (
    <RailPanel
      title={t('feeds', 'recent.title')}
      action={
        <Button variant="ghost" size="sm" onActivate={clearRecent}>
          {t('feeds', 'recent.clear')}
        </Button>
      }
    >
      <RecentPosts
        posts={posts}
        locale={locale}
        now={new Date(known.now)}
        labels={{
          nsfw: t('ui', 'post.nsfw'),
          nsfl: t('ui', 'post.nsfl'),
          points: (count) => translatePlural(locale, 'feeds', 'recent.points', count),
          comments: (count) => translatePlural(locale, 'ui', 'post.comments', count),
          more: t('feeds', 'recent.more'),
          fewer: t('feeds', 'recent.fewer'),
        }}
      />
    </RailPanel>
  );
}
