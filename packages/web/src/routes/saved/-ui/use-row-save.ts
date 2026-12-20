import type { PostView } from '@feddit-core/schema/views';
import type { FeedRowSave } from '@feddit-core/ui/components/feed-row-actions';
import { useSaveConfirm } from '@feddit-core/ui/components/save-confirm.ts';
import { useToast } from '@feddit-core/ui/components/toast';
import { getRouteApi, useRouterState } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { savedPath } from '../../../shell/paths.ts';
import { failureKey, requestSave } from './save-request.ts';
import { MIN_PENDING_MS } from '../../post/-ui/follow-thread.tsx';

const root = getRouteApi('__root__');
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the row itself was told, and for which data: whose page (an actor id, '' signed out) and the post's state then. */
export type RowAnswer = { viewer: string; given: boolean; saved: boolean };

/**
 * The state the row shows: its own answer only while the page's data is still what it was then (the
 * same viewer, the same state of the post), else the data's. So another account signing in through
 * another tab (shell/viewer-sync.ts reloads the data) never sees the first one's save, and newer data
 * that says otherwise wins.
 */
export function shownSaved(mine: RowAnswer | null, now: Omit<RowAnswer, 'saved'>): boolean {
  return mine !== null && mine.viewer === now.viewer && mine.given === now.given ? mine.saved : now.given;
}

/**
 * A feed row menu's Save, Saved once saved (FeedRowActions' `save`), answering as the post page's More menu
 * does. The row keeps the post's state itself from the moment it changes (`saved`, for its byline's marker
 * too). While a request is out the item is disabled, the trigger is busy (a second at least, so a quick
 * answer does not flicker) and a second choice does nothing; then the trigger shows the bookmark for a moment
 * (`mark`) and a polite status says what changed, or a refusal comes in a toast and leaves the state as it
 * was. Until the page has hydrated, and with scripts off, the menu cannot open: `form` is
 * then a plain POST /saved that comes back to this address (-post.ts, through safeRedirect). Known gap:
 * the feed's kept place (Back) still holds the state the batch loaded with, until the page's data
 * comes again; writing it there belongs to the feed's own reconciliation.
 */
export function useRowSave(post: PostView): FeedRowSave {
  const { t } = useTranslate();
  const toast = useToast();
  const confirm = useSaveConfirm();
  const viewer = root.useLoaderData({ select: ({ session }) => session?.actorId ?? '' });
  // The path and query only: the server never sees a fragment, so the two renders agree.
  const here = useRouterState({ select: ({ location }) => location.pathname + location.searchStr });
  const given = post.saved === true;
  const [mine, setMine] = useState<RowAnswer | null>(null);
  const saved = shownSaved(mine, { viewer, given });
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const intent = saved ? 'unsave' : 'save';

  const onSave = () => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    confirm.clear();
    void Promise.all([requestSave(intent, post.id), wait(MIN_PENDING_MS)]).then(([outcome]) => {
      busy.current = false;
      setPending(false);
      if (!outcome.ok) return void toast.add(t('saves', failureKey(intent, outcome.reason)), { variant: 'danger' });
      setMine({ viewer, given, saved: outcome.saved });
      confirm.play(outcome.saved, t('saves', outcome.saved ? 'status.saved' : 'status.unsaved'));
    });
  };
  return {
    label: t('saves', saved ? 'action.saved' : 'action.save'),
    saved,
    name: `${t('saves', 'action.saved')}, ${t('saves', 'action.unsave')}`,
    onSave,
    pending,
    mark: confirm.mark,
    said: confirm.said,
    form: {
      action: savedPath,
      fields: { intent, postId: post.id, back: here },
      label: t('saves', saved ? 'action.unsaveOn' : 'action.saveOn', { title: post.title }),
    },
  };
}
