import { Button } from '@feddit-core/ui/components/button';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { type } from 'arktype';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { asFormError, type FormError } from '../../../auth/-ui/errors.ts';
import { MIN_PENDING_MS } from '../../../settings/api-tokens/-ui/send.ts';
import { AccountFields, CopyMessage, CreatedTitle, messageFor, refusal } from './-form.tsx';
import { Created, createAccountPath, refusedField, type Typed } from './-shared.ts';

const Answer = type({ 'created?': Created, 'error?': 'string', 'redirect?': 'string' });

/** Posts the form by fetch; answers no sooner than MIN_PENDING_MS after the press, so the spinner does not flicker. */
async function send(body: URLSearchParams): Promise<typeof Answer.infer> {
  const held = new Promise((resolve) => setTimeout(resolve, MIN_PENDING_MS));
  let answer: typeof Answer.infer;
  try {
    const response = await fetch(createAccountPath, { method: 'POST', body, headers: { accept: 'application/json' } });
    const read = Answer(await response.json());
    answer = read instanceof type.errors ? { error: 'generic' } : read;
  } catch {
    answer = { error: 'network' };
  }
  await held;
  return answer;
}

function focusField(form: HTMLFormElement | null, name: keyof Typed) {
  const control = form?.elements.namedItem(name);
  if (control instanceof HTMLElement) control.focus();
}

/**
 * Create account in a Mux Dialog, loaded by CreateAccount (-control.tsx) on the first press: the form, then who was
 * made and what to tell them, until the admin closes it. `onClose` says whether an account was made.
 */
export default function CreateAccountDialog({
  paused,
  origin,
  onClose,
}: {
  paused: boolean;
  origin: string;
  onClose: (made: boolean) => void;
}) {
  const { t } = useTranslate();
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormError>();
  const [created, setCreated] = useState<Created>();
  const field = error && refusedField(error);

  // The first field as the dialog opens: opened with Enter, React Aria would hold the focus on the page behind
  // until the entrance ends (as in report-dialog.tsx). Then the field a refusal is about.
  useEffect(() => focusField(form.current, 'username'), []);
  useEffect(() => {
    if (field) focusField(form.current, field);
  }, [field]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const body = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) if (typeof value === 'string') body.append(name, value);
    setBusy(true);
    setError(undefined);
    const answer = await send(body);
    // Signed out meanwhile: the server names the sign-in page.
    if (answer.redirect) return window.location.assign(answer.redirect);
    setBusy(false);
    if (answer.created) setCreated(answer.created);
    else setError(asFormError(answer.error) ?? 'generic');
  }

  const close = () => {
    if (!busy) onClose(created !== undefined);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && close()}
      title={created ? <CreatedTitle created={created} origin={origin} /> : t('invites', 'account.create')}
      panelClassName="adm-dialog"
      actions={
        created ? (
          <>
            <CopyMessage message={messageFor(t, created, origin)} focus />
            <Button variant="primary" onActivate={close}>
              {t('invites', 'account.done')}
            </Button>
          </>
        ) : (
          <>
            <Button variant="neutral" onActivate={close} disabled={busy}>
              {t('admin', 'questions.cancel')}
            </Button>
            <Button type="submit" form={formId} variant="primary" pending={busy} aria-busy={busy}>
              {t('invites', 'account.create')}
            </Button>
          </>
        )
      }
    >
      {created ? (
        <Text as="p" role="status">
          {t('invites', 'account.next', { host: new URL(origin).host })}
        </Text>
      ) : (
        <form
          ref={form}
          id={formId}
          method="post"
          action={createAccountPath}
          className="adm-account"
          aria-label={t('invites', 'account.create')}
          aria-busy={busy}
          onSubmit={(event) => void submit(event)}
        >
          {error && !field && (
            <Notice role="alert" tone="danger">
              {refusal(t, error)}
            </Notice>
          )}
          <AccountFields paused={paused} error={error} onCorrected={() => setError(undefined)} />
        </form>
      )}
    </Dialog>
  );
}
