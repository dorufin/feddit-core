import { useRouter } from '@tanstack/react-router';
import { type } from 'arktype';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { tabOfKind, blocksPath } from '../-tabs.ts';
import { Notice } from '@feddit-core/ui/components/notice';
import { blockError } from './errors.ts';

const Answer = type({ 'redirect?': 'string', 'error?': 'string' });
type Kind = 'person' | 'community' | 'instance';

/**
 * Posts a block form's fields to /settings/blocks by fetch, as BlockForm does once hydrated: the
 * address the server names to go to next, or the refusal's code ('generic' for an answer it cannot
 * read). A failed request throws. A hover card's Block sends `{ intent: 'add', kind, target, back }`.
 */
export async function sendBlock(
  fields: Record<string, string>,
  body = new URLSearchParams(),
): Promise<{ redirect?: string } | { error: string }> {
  const response = await fetch(`${blocksPath}?${new URLSearchParams(fields)}`, {
    method: 'POST',
    body,
    headers: { accept: 'application/json' },
  });
  const answer = Answer(await response.json());
  if (answer instanceof type.errors) return { error: 'generic' };
  return answer.error ? { error: answer.error } : { ...(answer.redirect !== undefined && { redirect: answer.redirect }) };
}

/** Where the visitor is now: the path and query, as a block's `from` and its redirect compare them. */
export const hereNow = () => window.location.pathname + window.location.search;

/**
 * What follows an accepted block (`redirect`, the address the server names), pressed at `from`: go there, then
 * load its data again, as a new address can keep the same loader inputs (/settings/blocks becomes ?tab=people)
 * and the router would keep the list from before the change. A visitor who moved on while the block was on its
 * way stays where they went; only that page's data reloads, so it reflects the block.
 */
export async function followBlock(router: ReturnType<typeof useRouter>, redirect: string | undefined, from: string) {
  const moved = hereNow() !== from;
  if (!moved && redirect && redirect.split('#')[0] !== from) await router.navigate({ href: redirect });
  await router.invalidate();
}

/**
 * A form that posts to /settings/blocks and works without JavaScript (the server answers 303).
 * Once hydrated it posts by fetch (Accept: application/json), shows a refusal in place with
 * what was typed kept, and on success goes where the server says (the blocks page's tab, or
 * back to the page a slot sits on) and reloads that page's data. `fields` travel in the form's
 * address (`?intent=add&kind=person`), which the handler reads under the body (-post.ts). With `leaves`,
 * a success first takes the form's row out of the list (an unblock), before the page moves on.
 */
export function BlockForm({
  fields,
  kind,
  className,
  leaves,
  children,
}: {
  fields: Record<string, string>;
  kind: Kind;
  className?: string;
  leaves?: (form: HTMLFormElement) => Promise<void>;
  children: ReactNode;
}) {
  const { t } = useTranslate();
  const router = useRouter();
  const [error, setError] = useState<{ code: string; query: string }>();
  const [busy, setBusy] = useState(false);
  // Set from the press until the answer is in, so a second press, or Enter in the field, posts nothing
  // meanwhile (as the account forms do). A ref, not the state, so two presses before a render are refused too.
  const sending = useRef(false);
  const action = `${blocksPath}?${new URLSearchParams(fields)}`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    const form = event.currentTarget;
    const submitter = event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter : null;
    const body = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget, submitter)) if (typeof value === 'string') body.append(name, value);
    const query = body.get('handle') ?? '';
    const fail = (code: string) => setError({ code, query });
    const from = hereNow();
    setBusy(true);
    try {
      const answer = await sendBlock(fields, body);
      if ('error' in answer) return fail(answer.error);
      setError(undefined);
      // A session that ran out is sent to sign in, which is followed below: nothing was unblocked, so nothing leaves.
      if (!answer.redirect?.startsWith('/auth/')) await leaves?.(form);
      await followBlock(router, answer.redirect, from);
    } catch {
      fail('network');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const message = error && blockError(error.code, tabOfKind[kind], error.query);
  return (
    <form method="post" action={action} aria-busy={busy} className={className} onSubmit={submit}>
      {children}
      {message && (
        <Notice tone="danger" role="alert">
          {t('blocks', message.key, message.params)}
        </Notice>
      )}
    </form>
  );
}
