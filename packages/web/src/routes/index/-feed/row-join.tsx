import type { CommunityStanding } from '@feddit-core/core/communities/standing';
import type { ActorRef } from '@feddit-core/schema/views';
import { JoinButton } from '@feddit-core/ui/components/join-button';
import { useToast } from '@feddit-core/ui/components/toast';
import { type } from 'arktype';
import type { FormEvent } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { setJoinPress, useJoinPress } from '../../../shell/join-state.ts';
import { communityPath } from '../../../shell/paths.ts';
import { errorKey } from '../../c/-errors.ts';
import { MIN_PENDING_MS } from '../../post/-ui/follow-thread.tsx';

const Answer = type({ 'ok?': 'boolean', 'error?': 'string' });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A row's Join at its top right (PostRow's `join`), for a community the viewer has not joined: the community page's
 * form and words, Feddit's JoinButton at sm. A press posts that form by fetch, busy for a second at least; the answer
 * shows on every row of the community and its hover card (join-state.ts): Joined with its check, or Pending for a
 * remote community, until the list next loads, when a joined community's rows have no Join. A press on Joined leaves
 * and one on Pending cancels the request, as on the community page. A refusal comes in a danger toast with the
 * community page's words, and the button stays as it was. Nothing for a viewer banned there. Without scripts the
 * form posts to the community page.
 */
export function RowJoin({ community, standing }: { community: ActorRef; standing: CommunityStanding }) {
  const { t } = useTranslate();
  const toast = useToast();
  const press = useJoinPress(community.id);
  const pressed = press && press.from === standing ? press : undefined;
  if (standing === 'banned' || (standing === 'joined' && !pressed)) return null;
  const state = pressed?.state ?? (standing === 'pending' ? 'pending' : 'none');
  const busy = pressed?.busy ?? false;
  const intent = state === 'none' ? 'follow' : 'unfollow';
  const href = communityPath(community);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || standing === 'banned') return;
    const from = standing;
    setJoinPress(community.id, { from, state, busy: true });
    let next = state;
    let refused: string | null = null;
    try {
      const [response] = await Promise.all([
        fetch(href, { method: 'POST', body: new URLSearchParams({ intent }), headers: { accept: 'application/json' } }),
        wait(MIN_PENDING_MS),
      ]);
      const answer = Answer(await response.json());
      refused = answer instanceof type.errors ? 'generic' : answer.ok ? null : (answer.error ?? 'generic');
      // A local community takes the follow at once; a remote one waits for its server's Accept.
      if (!refused) next = intent === 'follow' ? (community.local ? 'joined' : 'pending') : 'none';
    } catch {
      refused = 'generic';
    }
    setJoinPress(community.id, { from, state: next, busy: false });
    if (refused) toast.add(t('communities', errorKey(refused)), { variant: 'danger' });
  }

  return (
    <form method="post" action={href} className="pb-post__join" onSubmit={(event) => void submit(event)} aria-busy={busy || undefined}>
      <input type="hidden" name="intent" value={intent} />
      <JoinButton
        state={state}
        size="sm"
        busy={busy}
        labels={{
          join: t('communities', 'page.join'),
          joined: t('communities', 'page.joined'),
          leave: t('communities', 'page.leave'),
          pending: t('communities', 'page.pending'),
          cancel: t('communities', 'page.cancelPending'),
        }}
      />
    </form>
  );
}
