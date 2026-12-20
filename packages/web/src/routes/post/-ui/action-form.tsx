import { useRouter } from '@tanstack/react-router';
import { type } from 'arktype';
import { Button } from '@feddit-core/ui/components/button';
import { Notice } from '@feddit-core/ui/components/notice';
import { useState, type FormEvent } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { asPostError, errorKey, type PostError } from './errors.ts';

const Answer = type({ 'ok?': 'boolean', 'error?': 'string' });

/**
 * Posts `body` (the intent among it) to the post page by fetch, as the form would without scripts, and asks
 * for JSON: nothing once it is done, or the refusal to show. ActionForm and the More menu's Delete
 * (post-menu.tsx) both send through here, so the request is the same.
 */
export async function sendPostAction(action: string, body: URLSearchParams): Promise<PostError | undefined> {
  try {
    const response = await fetch(action, { method: 'POST', body, headers: { accept: 'application/json' } });
    const answer = Answer(await response.json());
    if (answer instanceof type.errors) return 'generic';
    return answer.ok ? undefined : (asPostError(answer.error) ?? 'generic');
  } catch {
    return 'network';
  }
}

/**
 * A one-button form that posts to the post page and works without JavaScript (the server
 * answers 303 back to the page); the intent rides on the submit button. Once hydrated it posts by fetch (Accept: application/json), shows a
 * refusal in place and, on success, reloads the page's data instead of navigating. Restore is a neutral button;
 * Delete, which only the More menu's forms without scripts draw (post-menu.tsx), a danger-ghost one.
 */
export function ActionForm({
  action,
  intent,
  label,
  className,
}: {
  action: string;
  intent: 'delete' | 'restore';
  label: string;
  className?: string;
}) {
  const { t } = useTranslate();
  const router = useRouter();
  const [error, setError] = useState<PostError>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter : null;
    const body = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget, submitter)) if (typeof value === 'string') body.append(name, value);
    setBusy(true);
    try {
      const refused = await sendPostAction(action, body);
      setError(refused);
      if (!refused) await router.invalidate();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" action={action} aria-busy={busy} className={className} onSubmit={submit}>
      <Button
        type="submit"
        name="intent"
        value={intent}
        variant={intent === 'delete' ? 'danger-ghost' : 'neutral'}
        size="sm"
        pending={busy}
      >
        {label}
      </Button>
      {error && (
        <Notice tone="danger" role="alert" className="post-error">
          {t('posts', errorKey(error))}
        </Notice>
      )}
    </form>
  );
}
