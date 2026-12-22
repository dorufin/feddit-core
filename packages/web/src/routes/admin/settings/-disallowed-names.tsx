import { ACTOR_NAME } from '@feddit-core/schema/actor-urls';
import { disallowedBy, DISALLOWED_NAMES_MAX, patternProblem, patternShape } from '@feddit-core/schema/disallowed-names';
import { RESERVED_NAMES } from '@feddit-core/schema/identity';
import { Input } from '@feddit-core/ui/components/input';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useState } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { Verdict } from './-answer.tsx';
import { namesProblems } from './-form.ts';
import { AreaField } from './-ui.tsx';

const quiet = { autoComplete: 'off', autoCapitalize: 'none', spellCheck: false } as const;

/**
 * The names nobody may sign up with or give a community they make: a box with one pattern per line, and
 * Try a name, which checks a name against the box as typed. While `marked`, each wrong line is named, and the
 * message follows the typing; the form decides when the mark comes and goes (-save-form.tsx).
 */
export function DisallowedNames({
  name,
  saved,
  marked,
  typed,
  autoFocus,
}: {
  name: string;
  saved: readonly string[];
  /** The form refused this field. */
  marked: boolean;
  /** What the server refused, when the address could carry it. */
  typed: string | undefined;
  autoFocus: boolean;
}) {
  const { t } = useTranslate();
  const [text, setText] = useState(typed ?? saved.join('\n'));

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
        label={t('admin', 'settings.names')}
        hint={t('admin', 'settings.names.hint')}
        error={marked ? messages.join(' ') : undefined}
        name={name}
        defaultValue={text}
        onText={setText}
        rows={4}
        autoFocus={autoFocus}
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
          <Verdict good={why === null}>{why ?? t('admin', 'settings.names.try.free')}</Verdict>
        ) : (
          t('admin', 'settings.names.try.hint')
        )}
      </Input.Description>
    </Input.Root>
  );
}
