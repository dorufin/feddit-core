import { SIGNUP_QUESTIONS_MAX, type SignupQuestionAdmin } from '@feddit-core/schema/signup-questions';
import { Badge } from '@feddit-core/ui/components/badge';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { Card } from '@feddit-core/ui/components/card';
import { IconButton } from '@feddit-core/ui/components/icon-button';
import { ArrowDown, ArrowUp } from '@feddit-core/ui/components/icons';
import { Input } from '@feddit-core/ui/components/input';
import { Text } from '@feddit-core/ui/components/text';
import { translatePlural } from '../../../i18n/translate.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { adminPaths } from '../../../shell/paths.ts';
import { AdminRow, AdminRows } from '../-rows.tsx';
import { SectionTitle } from '../settings/-ui.tsx';

// The Sign-up questions section of Registration and invites: the questions in the order Finish your
// account asks them, each moved up or down by a plain form post (no scripts needed), or the starter
// question offered while there are none. Editing a question and the answers are pages under the tab.

export const questionsPath = `${adminPaths.registration}/questions`;
export const questionPath = (id: string) => `${questionsPath}/${id}`;
export const answersPath = `${adminPaths.registration}/answers`;
/** The edit page for a new question, filled in with the starter question. */
export const starterPath = `${questionPath('new')}?starter=1`;

const moveForm = (way: 'up' | 'down') => `move-question-${way}`;

/** The starter question's options, in the admin catalogue: `questions.starter.option.<n>`. */
export const starterOptions = [1, 2, 3, 4, 5, 6] as const;

export function QuestionsSection({ questions, site }: { questions: SignupQuestionAdmin[]; site: string }) {
  const { t, locale } = useTranslate();
  const kindLine = (question: SignupQuestionAdmin) =>
    question.kind === 'text'
      ? t('admin', 'questions.kind.text')
      : t('admin', question.other ? 'questions.kind.choiceOther' : 'questions.kind.choice', { count: question.options.length });
  return (
    <section className="adm-section" aria-labelledby="questions-title">
      <SectionTitle id="questions-title">{t('admin', 'questions.title')}</SectionTitle>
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
          <Text as="p" size="sm" color="muted">
            {t('admin', 'questions.order')}
          </Text>
          {(['up', 'down'] as const).map((way) => (
            <form key={way} id={moveForm(way)} method="post" action={adminPaths.registration} hidden>
              <Input.Input type="hidden" name="intent" value="question-move" />
              <Input.Input type="hidden" name="direction" value={way} />
            </form>
          ))}
          <AdminRows label={t('admin', 'questions.title')}>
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
                      type="submit"
                      form={moveForm('up')}
                      name="question"
                      value={question.id}
                      variant="ghost"
                      size="sm"
                      disabled={index === 0}
                      aria-label={t('admin', 'questions.moveUp', { question: question.text })}
                    >
                      <ArrowUp />
                    </IconButton>
                    <IconButton
                      type="submit"
                      form={moveForm('down')}
                      name="question"
                      value={question.id}
                      variant="ghost"
                      size="sm"
                      disabled={index === questions.length - 1}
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
    </section>
  );
}
