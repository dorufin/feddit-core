import { ACTOR_NAME } from '@feddit-core/schema/actor-urls';
import { disallowedBy, DISALLOWED_NAMES_MAX, patternProblem, patternShape } from '@feddit-core/schema/disallowed-names';
import { RESERVED_NAMES } from '@feddit-core/schema/identity';
import { CircleAlertIcon, CircleCheckIcon } from '@feddit-core/ui/components/icons';
import { Input } from '@feddit-core/ui/components/input';
import { Text } from '@feddit-core/ui/components/text';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useEffect, useRef, useState } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { namesProblems } from './-form.ts';
import { AreaField } from './-ui.tsx';

const quiet = { autoComplete: 'off', autoCapitalize: 'none', spellCheck: false } as const;

/**
 * The names nobody may sign up with or give a community they make: a box with one pattern per line, and
 * Try a name, which checks a name against the box as typed. Hydrated, a Save with wrong lines is stopped
 * here, so nothing typed anywhere in the form is lost; with scripts off the server refuses it and `typed`
 * brings the box back. Either way each wrong line is named.
 */
export function DisallowedNames({
  name,
  saved,
  refused,
  typed,
}: {
  name: string;
  saved: readonly string[];
  /** The server refused this field. */
  refused: boolean;
  /** What it refused, when the address could carry it. */
  typed: string | undefined;
}) {
  const { t } = useTranslate();
  const [text, setText] = useState(typed ?? saved.join('\n'));
  // Set by a refused Save, cleared once every line is right: typing never starts a message, it only updates or ends one.
  const [marked, setMarked] = useState(refused);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const form = box.current?.form;
    if (!form) return;
    const check = (event: SubmitEvent) => {
      if (!box.current || namesProblems(box.current.value).length === 0) return;
      event.preventDefault();
      setMarked(true);
      box.current.focus();
    };
    form.addEventListener('submit', check);
    return () => form.removeEventListener('submit', check);
  }, []);

  const messages = namesProblems(text).map((problem) => {
    if (problem.kind === 'tooMany') return t('admin', 'settings.names.tooMany', { count: problem.count, max: DISALLOWED_NAMES_MAX });
    const { kind, ...params } = problem;
    return t('admin', `settings.names.${kind}`, params);
  });
  // Refused, but the address could not carry what was: the saved list is in the box, and no line of it is wrong.
  if (messages.length === 0) messages.push(t('admin', 'settings.invalid'));
  return (
    <>
      <AreaField
        ref={box}
        label={t('admin', 'settings.names')}
        hint={t('admin', 'settings.names.hint')}
        error={marked ? messages.join(' ') : undefined}
        name={name}
        defaultValue={text}
        onText={(next) => {
          setText(next);
          if (namesProblems(next).length === 0) setMarked(false);
        }}
        rows={4}
        {...quiet}
      />
      <TryName text={text} />
    </>
  );
}

/** Says whether a name could be used with the list in `text`, wrong lines left out. It has no `name`, so no form sends it. */
function TryName({ text }: { text: string }) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  const [typed, setTyped] = useState('');
  const name = typed.trim();
  /** Why the name cannot be used; null when it can. */
  const reason = () => {
    if (!ACTOR_NAME.test(name)) return t('admin', 'settings.names.try.invalid');
    if (RESERVED_NAMES.has(name.toLowerCase())) return t('admin', 'settings.names.try.reserved');
    const patterns = text.split('\n').map((line) => line.trim());
    const pattern = disallowedBy(
      name,
      patterns.filter((line) => !patternProblem(line)),
    );
    if (pattern === undefined) return null;
    const { kind, text: part } = patternShape(pattern);
    return t('admin', `settings.names.try.${kind}`, { text: part });
  };
  const why = name ? reason() : null;
  return (
    <Input.Root className="adm-try" value={typed} onChange={setTyped} disabled={!hydrated}>
      <Input.Label>{t('admin', 'settings.names.try')}</Input.Label>
      <Input.Input
        {...quiet}
        // Enter would save the whole form.
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault();
        }}
      />
      <Input.Description role="status">
        {name ? (
          <Text as="span" size="sm" color="muted" className="adm-try__answer">
            <span className="adm-try__icon" data-free={why === null ? '' : undefined}>
              {why === null ? <CircleCheckIcon /> : <CircleAlertIcon />}
            </span>
            {why ?? t('admin', 'settings.names.try.free')}
          </Text>
        ) : (
          t('admin', 'settings.names.try.hint')
        )}
      </Input.Description>
    </Input.Root>
  );
}
