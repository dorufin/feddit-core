import { IconButton } from '@feddit-core/ui/components/icon-button';
import { BellIcon, BellRingIcon } from '@feddit-core/ui/components/icons';
import { Text } from '@feddit-core/ui/components/text';
import { useToast } from '@feddit-core/ui/components/toast';
import { Tooltip } from '@feddit-core/ui/components/tooltip';
import { useRouter } from '@tanstack/react-router';
import { type } from 'arktype';
import { useState, useSyncExternalStore, type AnimationEvent, type FormEvent } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { watchAction } from '../../notifications/-search.ts';

// Follow thread on the post page (Commons' Thread.tsx FollowBell; lane f-notify): the bell in the view
// header, the thread's one control for it. The bell is a plain form, so it follows and unfollows without
// scripts (the inbox's endpoint answers 303 back to the post); once hydrated a press changes it by fetch,
// shows the change at once, goes back on a refusal (with a toast), and says it politely once it is saved.
// A press also marks the bell with the state it asked for (`data-changed`), so post.css rings the bell on
// a follow and settles it on an unfollow: only on a press, never as the page loads or moves to another post.

/** The state a press asked for, by post, until the server answers: what the bell shows meanwhile. */
const asked = new Map<string, boolean>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const setAsked = (postId: string, watching: boolean | undefined) => {
  if (watching === undefined) asked.delete(postId);
  else asked.set(postId, watching);
  for (const listener of listeners) listener();
};

const Answer = type({ ok: 'true', watching: 'boolean' }).or({ error: 'string' });

/** The post's follow state for the bell: what is shown, whether a change is on its way, what was said, what a press asked for, and the change itself. */
export function useFollowThread(postId: string, watching: boolean) {
  const { t } = useTranslate();
  const router = useRouter();
  const toast = useToast();
  const wanted = useSyncExternalStore(
    subscribe,
    () => asked.get(postId),
    () => undefined,
  );
  // By post: the page is reused from one post to the next, and what was said about one is not the other's.
  const [said, setSaid] = useState<{ postId: string; text: string } | null>(null);
  // What the last press asked for, by post as `said` is, until its animation ends.
  const [pressed, setPressed] = useState<{ postId: string; on: boolean } | null>(null);
  async function change(next: boolean) {
    if (asked.has(postId)) return;
    setAsked(postId, next);
    setPressed({ postId, on: next });
    setSaid(null);
    let answer: typeof Answer.infer | { error: string };
    try {
      const response = await fetch(watchAction(next ? 'watch' : 'unwatch', postId), {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
        body: '',
      });
      const read = Answer(await response.json());
      answer = read instanceof type.errors ? { error: 'generic' } : read;
    } catch {
      answer = { error: 'network' };
    }
    if ('ok' in answer) {
      await router.invalidate();
      setSaid({ postId, text: t('watches', answer.watching ? 'status.on' : 'status.off') });
    } else toast.add(t('watches', 'error'), { variant: 'danger' });
    setAsked(postId, undefined);
  }
  return {
    on: wanted ?? watching,
    pending: wanted !== undefined,
    said: said?.postId === postId ? said.text : '',
    changed: pressed?.postId === postId ? pressed.on : undefined,
    settled: () => setPressed(null),
    change,
  };
}

/** What useFollowThread hands the bell. */
export type FollowThread = ReturnType<typeof useFollowThread>;

/**
 * The bell in the post's view header: a toggle (aria-pressed) whose name stays "Follow thread", with a
 * tooltip saying what following does, in a form that posts without scripts. `pending` marks it busy (its
 * icon stays, so a press's animation shows); `said` is the polite status once a change is saved; `changed`
 * is what a press asked for, which post.css animates while it agrees with `on`, and `onSettled` clears it.
 */
export function FollowBellButton({
  postId,
  on,
  pending,
  said = '',
  changed,
  onSubmit,
  onSettled,
}: {
  postId: string;
  on: boolean;
  pending: boolean;
  said?: string;
  changed?: boolean | undefined;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  onSettled?: () => void;
}) {
  const { t } = useTranslate();
  // Only the bell's own animations (post.css): the tooltip's, from its portal, bubble here through React too.
  const settle = (event: AnimationEvent) => {
    if (event.animationName.startsWith('post-bell-')) onSettled?.();
  };
  return (
    <form
      method="post"
      action={watchAction(on ? 'unwatch' : 'watch', postId)}
      onSubmit={onSubmit}
      onAnimationEnd={settle}
      className="post-follow"
    >
      <Tooltip
        content={t('watches', 'follow.note')}
        trigger={
          <IconButton
            type="submit"
            variant="ghost"
            aria-label={t('watches', 'follow')}
            aria-pressed={on}
            aria-busy={pending || undefined}
            data-state={on ? 'on' : 'off'}
            data-changed={changed === undefined ? undefined : changed ? 'on' : 'off'}
          >
            {on ? <BellRingIcon aria-hidden="true" /> : <BellIcon aria-hidden="true" />}
          </IconButton>
        }
      />
      <Text as="span" role="status" className="pb-sr">
        {said}
      </Text>
    </form>
  );
}

/** The bell, live: a press changes the follow at once, by fetch once hydrated, and rings or settles it. */
export function FollowBell({ postId, follow }: { postId: string; follow: FollowThread }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void follow.change(!follow.on);
  };
  return (
    <FollowBellButton
      postId={postId}
      on={follow.on}
      pending={follow.pending}
      said={follow.said}
      changed={follow.changed}
      onSubmit={submit}
      onSettled={follow.settled}
    />
  );
}
