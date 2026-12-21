import { CommentRowsSkeleton, PersonSkeleton, RailSkeleton } from '@feddit-core/ui/skeleton/skeletons';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { FeedRowsPending } from '../../../../shell/pending.tsx';
import { usePrefs } from '../../../../shell/prefs.tsx';
import { Rail } from '../../../../shell/rail.tsx';

const route = getRouteApi('/u/$handle/');

/** The list's loading host, inside the page while another tab, sort or page loads: comment rows on Comments, else a feed's. */
export function ProfileRowsPending() {
  const { t } = useTranslate();
  const { prefs } = usePrefs();
  if (route.useSearch().tab !== 'comments') return <FeedRowsPending />;
  return (
    <div className="pb-rows" aria-busy="true">
      <CommentRowsSkeleton density={prefs.density} label={t('shell', 'loading.posts')} />
    </div>
  );
}

/** The whole page's loading host on the first arrival (as shell/pending.tsx's): the person and the tabs' row, the list's own host, and the aside's blocks. */
export function ProfilePending({ children }: { children: ReactNode }) {
  const { t } = useTranslate();
  return (
    <>
      <main className="pb-page" aria-busy="true">
        <PersonSkeleton />
        {children}
      </main>
      <Rail label={t('shell', 'loading.posts')}>
        <RailSkeleton />
      </Rail>
    </>
  );
}
