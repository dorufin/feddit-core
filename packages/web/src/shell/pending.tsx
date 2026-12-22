import { FeedSkeleton, InboxSkeleton, RailSkeleton, ThreadSkeleton } from '@feddit-core/ui/skeleton/skeletons';
import { Text } from '@feddit-core/ui/components/text';
import type { ReactNode } from 'react';
import { useTranslate } from '../i18n/use-translate.ts';
import { usePrefs } from './prefs.tsx';
import { Rail } from './rail.tsx';
import { ViewHeader } from './view-header.tsx';

/**
 * A route's loading host (Commons, the mock's notes/loading.md): while a page's data takes longer than the
 * router's pending delay, the frame stays and the page's <main> is busy, holding the skeleton of what is
 * coming, whose one status says what is loading. Only a navigation in the browser shows one: the server
 * waits for the data. A route that draws its own view header (`viewHeader: 'own'`) draws it in its host
 * too, from what it knows before its data, with the app's own styles only (its page's stylesheet comes with
 * the page): the shell leaves its default bar out while it loads. An admin or settings page's layout draws
 * the <main> and the bar around its host instead (shell/area-page.ts). A page that arrives with a rail has its
 * blocks in the host, so the centre keeps its place.
 */
function Pending({ className, room, children }: { className: string; room?: boolean; children: ReactNode }) {
  return (
    <main className={className} data-rail={room ? 'room' : undefined} aria-busy="true">
      {children}
    </main>
  );
}

/**
 * A feed's rows, in the viewer's density, under `header` (a feed's own bar, index/-feed/feed-pending.tsx),
 * and the rail's blocks, or with `rail` false (Home, whose rail comes only with something to show) its room alone.
 */
export function FeedPending({ header, rail = true }: { header?: ReactNode; rail?: boolean }) {
  const { t } = useTranslate();
  return (
    <>
      <Pending className="pb-page" room={!rail}>
        {header}
        <FeedRowsPending />
      </Pending>
      {rail && (
        <Rail label={t('shell', 'loading.posts')}>
          <RailSkeleton />
        </Rail>
      )}
    </>
  );
}

/**
 * A feed's rows alone, in the viewer's density: the loading host of a list inside a page that stays while its next
 * tab loads (a profile's, shell/kept-page.ts).
 */
export function FeedRowsPending() {
  const { t } = useTranslate();
  const { prefs } = usePrefs();
  return (
    <div className="pb-rows" aria-busy="true">
      <FeedSkeleton density={prefs.density} label={t('shell', 'loading.posts')} />
    </div>
  );
}

/**
 * A post and the first screen of its thread, under the post page's bar (its community comes with the post),
 * and the rail's blocks.
 */
export function PostPending() {
  const { t } = useTranslate();
  return (
    <>
      <ViewHeader />
      <Pending className="pb-page">
        <ThreadSkeleton label={t('shell', 'loading.post')} />
      </Pending>
      <Rail label={t('shell', 'loading.post')}>
        <RailSkeleton />
      </Rail>
    </>
  );
}

/** The inbox's notices alone, while another filter or page loads under the inbox's header and tabs (shell/kept-page.ts). */
export function InboxListPending() {
  const { t } = useTranslate();
  return (
    <div aria-busy="true">
      <InboxSkeleton label={t('shell', 'loading.inbox')} />
    </div>
  );
}

/** The inbox's notices, under its bar with its name as the page's h1, as the loaded inbox has it (Mark all read comes with the notices). */
export function InboxPending() {
  const { t } = useTranslate();
  return (
    <Pending className="pb-inbox">
      <ViewHeader
        root
        title={
          <Text as="h1" variant="label" className="pb-frame-vh__title">
            {t('notifications', 'title')}
          </Text>
        }
      />
      <div className="pb-page pb-inbox__body">
        <InboxSkeleton label={t('shell', 'loading.inbox')} />
      </div>
    </Pending>
  );
}
