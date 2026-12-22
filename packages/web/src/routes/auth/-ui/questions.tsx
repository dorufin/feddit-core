import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { Select } from '@feddit-core/ui/components/select';
import { Text } from '@feddit-core/ui/components/text';
import {
  SIGNUP_OTHER,
  SIGNUP_OTHER_MAX,
  SIGNUP_TEXT_ANSWER_MAX,
  type SignupAnswersInput,
  type SignupQuestion,
} from '@feddit-core/schema/signup-questions';
import { useState } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { Field, useRefusal } from './form.tsx';

// The admin's sign-up questions on Finish your account: a choice question is a Select (like Month),
// whose "Somewhere else" opens a Where? box under it; a text question is a text field. They post as
// `q.<id>` (a choice), `t.<id>` (text) and `t.<id>.other`. Without scripts the Where? box is always there, labelled for
// "Somewhere else" only, and core ignores it for any other choice.

const PREFIX = 'q.';
/** Typed text (a text question, a choice's Where? box) posts under its own prefix. */
const TYPED = 't.';
const otherName = (id: string) => `${TYPED}${id}.other`;

/** The answers in a posted form, by question id. */
export function answersFromForm(fields: Readonly<Record<string, string>>): SignupAnswersInput {
  const answers: Record<string, { value: string; other?: string }> = {};
  for (const [name, value] of Object.entries(fields)) {
    const prefix = name.startsWith(PREFIX) ? PREFIX : name.startsWith(TYPED) && !name.endsWith('.other') ? TYPED : null;
    if (prefix === null) continue;
    const id = name.slice(prefix.length);
    answers[id] = { value, other: fields[otherName(id)] };
  }
  return answers;
}

/**
 * The questions, empty at first. A refusal without scripts shows them empty again: nothing answered is kept in the
 * address. With scripts the page stays, and a question added meanwhile (the form reloads them) starts empty.
 */
export function SignupQuestions({ questions }: { questions: readonly SignupQuestion[] }) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  const refusal = useRefusal();
  const [values, setValues] = useState<Record<string, string>>({});
  const [typedAfter, setTypedAfter] = useState<number>();
  const answered = (question: SignupQuestion) =>
    question.kind === 'text'
      ? (values[question.id] ?? '').trim() !== ''
      : (values[question.id] === SIGNUP_OTHER && question.other) || question.options.some((option) => option.id === values[question.id]);
  // After "answer the required questions", the ones still empty say so until one is answered; the first takes the summary's link.
  const missing =
    refusal?.error === 'signup.answer_required' && typedAfter !== refusal.answer
      ? questions.filter((question) => question.required && !answered(question)).map((question) => question.id)
      : [];
  const set = (id: string, value: string) => {
    setValues((current) => ({ ...current, [id]: value }));
    if (refusal) setTypedAfter(refusal.answer);
  };
  const label = (question: SignupQuestion) =>
    question.required ? question.text : t('auth', 'questions.optional', { label: question.text });
  return questions.map((question) => {
    const name = `${question.kind === 'choice' ? PREFIX : TYPED}${question.id}`;
    const invalid = missing.includes(question.id);
    return (
      <div key={question.id} className="auth-question" id={invalid && missing[0] === question.id ? refusal?.id : undefined}>
        {question.kind === 'choice' ? (
          <>
            <Select
              label={label(question)}
              name={name}
              required={question.required}
              placeholder={t('auth', 'questions.choose')}
              items={[...question.options, ...(question.other ? [{ id: SIGNUP_OTHER, label: t('auth', 'questions.other') }] : [])]}
              value={values[question.id] ?? ''}
              onChange={(value) => set(question.id, value)}
              invalid={invalid}
              errorMessage={invalid ? t('auth', 'questions.choiceMissing') : undefined}
            />
            {/* Without scripts it cannot follow the choice, so it is always there (auth.css). */}
            {question.other && (!hydrated || values[question.id] === SIGNUP_OTHER) && (
              <div className={values[question.id] === SIGNUP_OTHER ? undefined : 'auth-question__no-script'}>
                <Field
                  label={t('auth', values[question.id] === SIGNUP_OTHER ? 'questions.where' : 'questions.whereNoScript')}
                  name={otherName(question.id)}
                  maxLength={SIGNUP_OTHER_MAX}
                  hint={t('auth', 'questions.whereHint', { max: SIGNUP_OTHER_MAX })}
                />
              </div>
            )}
          </>
        ) : (
          <Field
            label={label(question)}
            name={name}
            required={question.required}
            maxLength={SIGNUP_TEXT_ANSWER_MAX}
            onInput={(event) => set(question.id, event.currentTarget.value)}
            hint={
              invalid ? (
                <Text size="sm" className="auth-tone--error">
                  {t('auth', 'questions.textMissing')}
                </Text>
              ) : undefined
            }
          />
        )}
      </div>
    );
  });
}
