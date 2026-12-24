import { SIGNUP_QUESTIONS_MAX, type SignupQuestionAdmin } from '@feddit-core/schema/signup-questions';
import { Badge } from '@feddit-core/ui/components/badge';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { Card } from '@feddit-core/ui/components/card';
import { IconButton } from '@feddit-core/ui/components/icon-button';
import { ArrowDown, ArrowUp } from '@feddit-core/ui/components/icons';
import { Input } from '@feddit-core/ui/components/input';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { Reorder, type Moved } from '@feddit-core/ui/motion/reorder';
import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { translatePlural } from '../../../i18n/translate.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { PageSection } from '../../../shell/page-section.tsx';
import { adminPaths } from '../../../shell/paths.ts';
import { stillAt } from '../../../shell/still-at.ts';
import { asFormError, errorKey, type FormError } from '../../auth/-ui/errors.ts';
import { AdminRow, AdminRows } from '../-rows.tsx';

// The Sign-up questions section of Registration and invites: the questions in the order Finish your
// account asks them, each moved up or down by a form post (hydrated, by fetch, so the list moves in place;
// without scripts, the page loads again), or the starter question offered while there are none. Editing a question and the answers are pages under the tab.

export const questionsPath = `${adminPaths.registration}/questions`;
export const questionPath = (id: string) => `${questionsPath}/${id}`;
export const answersPath = `${adminPaths.registration}/answers`;
/** The edit page for a new question, filled in with the starter question. */
export const starterPath = `${questionPath('new')}?starter=1`;

type Way = 'up' | 'down';
const moveForm = (way: Way) => `move-question-${way}`;
const moveId = (question: string, way: Way) => `${moveForm(way)}-${question}`;

/** The starter question's options, in the admin catalogue: `questions.starter.option.<n>`. */
export const starterOptions = [1, 2, 3, 4, 5, 6] as const;

/** Posts one move as the page's form does: a refusal, or where the server sends the browser next. */
async function postMove(question: string, direction: Way): Promise<{ error: FormError } | { redirect: string }> {
  const body = new URLSearchParams({ intent: 'question-move', direction, question });
  try {
    const response = await fetch(adminPaths.registration, { method: 'POST', body, headers: { accept: 'application/json' } });
    const answer: { redirect?: string; error?: string } = await response.json();
    return answer.redirect ? { redirect: answer.redirect } : { error: asFormError(answer.error) ?? 'generic' };
  } catch {
    return { error: 'network' };
  }
}

/**
 * The hydrated side of a move: `submit` takes the form's press over and posts it, then draws the page's data
 * again. The row glides to its place, focus stays on the button pressed, or goes to the other at an end (unless the
 * person has gone elsewhere meanwhile), and `status` says the place. `error` is the last move's refusal, until the next
 * one starts; `busy` is the question on its way.
 */
function useMove(questions: SignupQuestionAdmin[]) {
  const { t } = useTranslate();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<FormError>();
  const moved: Moved = useRef(null);
  // The questions as drawn, set with them: read after the reload, it must not be one behind.
  const latest = useRef(questions);
  useLayoutEffect(() => {
    latest.current = questions;
  });
  const submit = (way: Way) => async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const pressed = event.nativeEvent.submitter;
    if (busy || !(pressed instanceof HTMLButtonElement)) return;
    const id = pressed.value;
    setBusy(id);
    setStatus('');
    setError(undefined);
    try {
      const answer = await postMove(id, way);
      if ('error' in answer) return setError(answer.error);
      // Signed out meanwhile: the answer names the sign-in page.
      if (!answer.redirect.startsWith(adminPaths.registration)) return window.location.assign(answer.redirect);
      const button = (which: Way) => document.getElementById(moveId(id, which));
      moved.current = () => [button(way)?.closest('li')].filter((row) => row != null);
      // A refusal that a form posted without scripts left in the address goes too, which loads nothing by itself.
      const { error: left, ...search } = router.state.location.search;
      if (left !== undefined) await router.navigate({ to: '/admin/registration', search, hash: true, replace: true, resetScroll: false });
      await router.invalidate();
      // The reloaded rows are drawn in the next frame; focus waits for them.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const index = latest.current.findIndex((question) => question.id === id);
      const question = latest.current[index];
      if (!question) return;
      const ended = way === 'up' ? index === 0 : index === latest.current.length - 1;
      if (stillAt(button('up'), button('down'))) button(ended ? (way === 'up' ? 'down' : 'up') : way)?.focus({ preventScroll: true });
      setStatus(t('admin', 'questions.place', { question: question.text, place: index + 1, total: latest.current.length }));
    } finally {
      setBusy(null);
    }
  };
  return { busy, status, error, moved, submit };
}

export function QuestionsSection({ questions, site }: { questions: SignupQuestionAdmin[]; site: string }) {
  const { t, locale } = useTranslate();
  const list = useRef<HTMLUListElement>(null);
  const { busy, status, error, moved, submit } = useMove(questions);
  const kindLine = (question: SignupQuestionAdmin) =>
    question.kind === 'text'
      ? t('admin', 'questions.kind.text')
      : t('admin', question.other ? 'questions.kind.choiceOther' : 'questions.kind.choice', { count: question.options.length });
  return (
    <PageSection id="questions" title={t('admin', 'questions.title')} hint={questions.length > 0 && t('admin', 'questions.order')}>
      {questions.length === 0 ? (
        <>
          <Text as="p">{t('admin', 'questions.empty')}</Text>
          <Card.Root variant="outlined" padding="sm">
            <div className="adm-example">
              <Text as="p" variant="label" size="md">
                {t('admin', 'questions.example', { question: t('admin', 'questions.starter.text', { site }) })}
              </Text>
              <Text as="p" size="sm" color="muted">
                {t('admin', 'questions.example.detail', {
                  options: starterOptions.map((n) => t('admin', `questions.starter.option.${n}`)).join(', '),
                })}
              </Text>
              <div>
                <ButtonLink href={starterPath} variant="neutral" size="sm">
                  {t('admin', 'questions.example.add')}
                </ButtonLink>
              </div>
            </div>
          </Card.Root>
          <div className="adm-line">
            <ButtonLink href={questionPath('new')}>{t('admin', 'questions.add')}</ButtonLink>
          </div>
        </>
      ) : (
        <>
          {(['up', 'down'] as const).map((way) => (
            <form key={way} id={moveForm(way)} method="post" action={adminPaths.registration} onSubmit={submit(way)} hidden>
              <Input.Input type="hidden" name="intent" value="question-move" />
              <Input.Input type="hidden" name="direction" value={way} />
            </form>
          ))}
          {error && (
            <Notice role="alert" tone="danger">
              {t('auth', errorKey(error))}
            </Notice>
          )}
          <Reorder
            order={questions.map(({ id }) => id).join(' ')}
            rows={() => list.current?.children}
            moved={moved}
            follow={(row) => stillAt(row)}
          >
            <AdminRows ref={list} label={t('admin', 'questions.title')}>
              {questions.map((question, index) => (
                <AdminRow
                  key={question.id}
                  title={question.text}
                  full={question.text}
                  status={
                    <>
                      <Badge tone="neutral">{t('admin', question.required ? 'questions.required' : 'questions.optional')}</Badge>{' '}
                      <Badge tone={question.enabled ? 'success' : 'warning'}>
                        {t('admin', question.enabled ? 'questions.on' : 'questions.off')}
                      </Badge>
                    </>
                  }
                  details={[kindLine(question), translatePlural(locale, 'admin', 'questions.answers', question.answers)]}
                  end={
                    <div className="adm-line">
                      <IconButton
                        id={moveId(question.id, 'up')}
                        type="submit"
                        form={moveForm('up')}
                        name="question"
                        value={question.id}
                        variant="ghost"
                        size="sm"
                        disabled={index === 0}
                        pending={busy === question.id}
                        aria-label={t('admin', 'questions.moveUp', { question: question.text })}
                      >
                        <ArrowUp />
                      </IconButton>
                      <IconButton
                        id={moveId(question.id, 'down')}
                        type="submit"
                        form={moveForm('down')}
                        name="question"
                        value={question.id}
                        variant="ghost"
                        size="sm"
                        disabled={index === questions.length - 1}
                        pending={busy === question.id}
                        aria-label={t('admin', 'questions.moveDown', { question: question.text })}
                      >
                        <ArrowDown />
                      </IconButton>
                      <ButtonLink
                        href={questionPath(question.id)}
                        variant="neutral"
                        size="sm"
                        aria-label={t('admin', 'questions.editOne', { question: question.text })}
                      >
                        {t('admin', 'questions.edit')}
                      </ButtonLink>
                    </div>
                  }
                />
              ))}
            </AdminRows>
          </Reorder>
          <Text role="status" className="pb-sr">
            {status}
          </Text>
          <div className="adm-line">
            {questions.length < SIGNUP_QUESTIONS_MAX && (
              <ButtonLink href={questionPath('new')} variant="neutral">
                {t('admin', 'questions.add')}
              </ButtonLink>
            )}
            <ButtonLink href={answersPath} variant="neutral">
              {t('admin', 'questions.seeAnswers')}
            </ButtonLink>
          </div>
        </>
      )}
    </PageSection>
  );
}
