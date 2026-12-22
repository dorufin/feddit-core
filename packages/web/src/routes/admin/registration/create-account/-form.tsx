import { Button } from '@feddit-core/ui/components/button';
import { Checkbox } from '@feddit-core/ui/components/checkbox';
import { BidiText } from '@feddit-core/ui/components/handle';
import { Text } from '@feddit-core/ui/components/text';
import { TextField } from '@feddit-core/ui/components/text-field';
import { useEffect, useRef, useState } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { errorKey, type FormError } from '../../../auth/-ui/errors.ts';
import { type Created, refusedField, type Typed } from './-shared.ts';

// The parts of Create account that its dialog and its page both draw.

type Translate = ReturnType<typeof useTranslate>['t'];

/** A refusal in this form's words: sign-up's, but for the two that speak to the person signing up. */
export function refusal(t: Translate, error: FormError): string {
  if (error === 'email.taken') return t('invites', 'account.emailTaken');
  if (error === 'age.declaration_required') return t('invites', 'account.ageNeeded');
  return t('auth', errorKey(error));
}

/**
 * The form's fields, with `error` on the one it is about until that one is changed (`onCorrected`). The box is not
 * `required`: core's refusal says what to confirm, where the browser would only ask for a tick.
 */
export function AccountFields({
  paused,
  typed,
  error,
  onCorrected,
}: {
  paused: boolean;
  typed?: Typed | undefined;
  error: FormError | undefined;
  onCorrected: () => void;
}) {
  const { t } = useTranslate();
  const field = error && refusedField(error);
  const state = (name: keyof Typed) => ({
    name,
    invalid: field === name,
    errorMessage: error && field === name ? refusal(t, error) : undefined,
    onChange: () => {
      if (field === name) onCorrected();
    },
  });
  return (
    <>
      {paused && <Text as="p">{t('invites', 'account.paused')}</Text>}
      <TextField
        {...state('username')}
        label={t('auth', 'signUp.username')}
        description={t('invites', 'account.usernameHint')}
        defaultValue={typed?.username}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        required
      />
      <TextField
        {...state('email')}
        label={t('auth', 'signUp.email')}
        type="email"
        defaultValue={typed?.email}
        autoComplete="off"
        required
      />
      <Checkbox {...state('ageConfirmed')} value="on" defaultChecked={typed?.ageConfirmed}>
        {t('invites', 'account.age')}
      </Checkbox>
    </>
  );
}

/** "Created @name@host", the result's title; a long name breaks rather than widening a phone's page. */
export function CreatedTitle({ created, origin }: { created: Created; origin: string }) {
  const { t } = useTranslate();
  return (
    <span className="adm-break">
      <BidiText text={t('invites', 'account.created', { handle: `@${created.name}@${new URL(origin).host}` })} />
    </span>
  );
}

/** What the admin sends the person: the site writes to nobody, and this is the one place the address appears. */
export const messageFor = (t: Translate, { name, email }: Created, origin: string) =>
  t('invites', 'account.message', { host: new URL(origin).host, name, link: new URL('/auth/sign-in', origin).href, email });

/** Copies the message. `focus` takes the focus as it appears, in the dialog, whose submit button has just gone. */
export function CopyMessage({ message, size, focus = false }: { message: string; size?: 'sm'; focus?: boolean }) {
  const { t } = useTranslate();
  const [copied, setCopied] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focus) button.current?.focus();
  }, [focus]);
  return (
    <Button
      ref={button}
      variant="neutral"
      size={size}
      onActivate={() => void navigator.clipboard.writeText(message).then(() => setCopied(true))}
    >
      {copied ? t('invites', 'admin.copied') : t('invites', 'account.copy')}
    </Button>
  );
}
