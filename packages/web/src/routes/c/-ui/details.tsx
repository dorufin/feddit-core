import { Avatar, avatarKey } from '@feddit-core/ui/components/avatar';
import { FactList, type Fact } from '@feddit-core/ui/components/fact-list';
import { Handle } from '@feddit-core/ui/components/handle';
import { JoinButton, type JoinState } from '@feddit-core/ui/components/join-button';
import { Link } from '@feddit-core/ui/components/link';
import { Prose } from '@feddit-core/ui/components/prose';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { Text } from '@feddit-core/ui/components/text';
import type { FollowState } from '@feddit-core/core/follows/read';
import { useRouter } from '@tanstack/react-router';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { useViewState } from '../../../shell/kept-page.ts';
import { userPath } from '../../../shell/paths.ts';
import { MIN_PENDING_MS } from '../../post/-ui/follow-thread.tsx';
import type { CommunityDetails } from '../-details.ts';
import { errorKey } from '../-errors.ts';

// What a community's page and its posts' pages both draw of it: Join, and the parts of its aside (community-page.tsx's
// charter, post/-ui/post-rail.tsx). Their styles are details.css, linked by both.

const joinState = (follow: FollowState): JoinState => (follow === 'accepted' ? 'joined' : follow === 'pending' ? 'pending' : 'none');
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Join, Joined (leave) or Pending (cancel), as a plain form post to the community's `path` (c/-intents.ts). Hydrated and
 * signed in, it posts by fetch, busy for a second at least, and reloads the page's data instead of navigating; a refusal
 * is said under the button and belongs to the view `at` (kept-page.ts). Without scripts, or to sign in first, the answer
 * comes back to `back`, else to the community's own page.
 */
export function JoinControl({
  path,
  follow,
  signedIn,
  at,
  back,
  size,
}: {
  path: string;
  follow: FollowState;
  signedIn: boolean;
  at: string;
  back?: string | undefined;
  size?: 'sm' | 'md';
}) {
  const { t } = useTranslate();
  const router = useRouter();
  const [failure, setFailure] = useViewState<string | null>(at, null);
  const [busy, setBusy] = useState(false);
  const state = joinState(follow);
  const intent = state === 'none' ? 'follow' : 'unfollow';

  async function submit(event: FormEvent<HTMLFormElement>) {
    if (!signedIn) return;
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const [response] = await Promise.all([
        fetch(path, { method: 'POST', body: new URLSearchParams({ intent }), headers: { accept: 'application/json' } }),
        wait(MIN_PENDING_MS),
      ]);
      const answer = (await response.json()) as { ok?: boolean; error?: string };
      setFailure(answer.ok ? null : (answer.error ?? 'generic'));
      await router.invalidate();
    } catch {
      setFailure('generic');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" action={path} onSubmit={(event) => void submit(event)} className="cm-join">
      <input type="hidden" name="intent" value={intent} />
      {back !== undefined && <input type="hidden" name="redirect" value={back} />}
      <JoinButton
        state={state}
        {...(size && { size })}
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

/** The community's numbers as this server holds them, and when it was created. */
export const CommunityStats = ({ stats }: Pick<CommunityDetails, 'stats'>) => (
  <FactList
    layout="stats"
    items={[
      { key: 'subscribers', ...stats.subscribers },
      { key: 'posts', ...stats.posts },
      { key: 'created', ...stats.created },
    ]}
  />
);

/** Where a community from another server lives, and how old the copy held here is; nothing for one that lives here. */
export const remoteFacts = (t: ReturnType<typeof useTranslate>['t'], remote: CommunityDetails['remote']): Fact[] =>
  remote
    ? [
        { key: 'home', label: t('communities', 'page.fact.home'), value: remote.home },
        { key: 'copy', label: t('communities', 'page.fact.copy'), value: remote.refreshed },
      ]
    : [];

/** The way to a community on its own server, when its address there is a web page's. */
export function OpenOnHome({ remote }: Pick<CommunityDetails, 'remote'>) {
  const { t } = useTranslate();
  if (!remote?.open) return null;
  return (
    <Text as="p" size="sm" className="cm-open">
      <Link href={remote.open} rel="noopener noreferrer nofollow">
        {t('communities', 'strip.open', { host: remote.home })}
      </Link>
    </Text>
  );
}

/**
 * The community's rules, always in full: they are content. `idPrefix` is for a second copy on a page (the info button's,
 * beside the aside's hidden one), so a footnote's link finds the note in its own copy; footnotes have the only ids there are.
 */
export function RulesPanel({ rules, idPrefix = '' }: Pick<CommunityDetails, 'rules'> & { idPrefix?: string | undefined }) {
  const { t } = useTranslate();
  return (
    <RailPanel title={t('communities', 'page.rules')}>
      {rules.length === 0 ? (
        <Text as="p" size="sm" color="muted">
          {t('communities', 'page.noRules')}
        </Text>
      ) : (
        <ol className="cm-rules">
          {rules.map((rule, index) => (
            <li key={index}>
              {rule.html ? (
                <>
                  <Text as="p" variant="label" size="sm">
                    {rule.title}
                  </Text>
                  <Prose className="cm-rule-body" size="sm" html={rule.html.replace(/( id="| href="#)(?=fn)/g, `$1${idPrefix}`)} />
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
  );
}

/** The community's moderators, each with their role and how far to trust it. `action` is the heading's (Manage). */
export function ModeratorsPanel({ moderators, action }: Pick<CommunityDetails, 'moderators'> & { action?: ReactNode }) {
  const { t } = useTranslate();
  return (
    <RailPanel title={t('communities', 'page.moderators')} action={action}>
      {moderators.length === 0 ? (
        <Text as="p" size="sm" color="muted">
          {t('communities', 'page.noModerators')}
        </Text>
      ) : (
        <ul className="cm-mods">
          {moderators.map((moderator) => (
            <li key={moderator.handle}>
              {/* As a feed row's author: the decorative avatar inside the handle's link, which the handle names. */}
              <Link href={userPath({ handle: moderator.handle })} className="cm-mod pb-link-quiet">
                <Avatar.Root size="sm" aria-hidden="true" colorKey={avatarKey('@', moderator.handle)}>
                  <Avatar.Fallback>{moderator.initial}</Avatar.Fallback>
                </Avatar.Root>
                <Text size="sm">
                  <Handle prefix="@" handle={moderator.handle} />
                </Text>
              </Link>
              <Text size="xs" color="muted" className="cm-mod__note">
                {moderator.note ? `${moderator.role}, ${moderator.note}` : moderator.role}
              </Text>
            </li>
          ))}
        </ul>
      )}
    </RailPanel>
  );
}
