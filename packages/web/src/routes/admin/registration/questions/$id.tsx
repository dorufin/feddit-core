import { readSetting } from '@feddit-core/core/settings/read';
import { adminSignupQuestion, changeSignupQuestionsAs, type SignupQuestionDraft } from '@feddit-core/core/signup-questions/admin';
import { localHandles } from '@feddit-core/core/identity/handles';
import {
  SIGNUP_OPTION_LABEL_MAX,
  SIGNUP_OPTIONS_MAX,
  SIGNUP_OTHER_MAX,
  SIGNUP_QUESTION_TEXT_MAX,
  SIGNUP_TEXT_ANSWER_MAX,
  type SignupQuestionAdmin,
  type SignupQuestionKind,
} from '@feddit-core/schema/signup-questions';
import { Breadcrumbs } from '@feddit-core/ui/components/breadcrumbs';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { IconButton } from '@feddit-core/ui/components/icon-button';
import { ArrowDown, ArrowUp, CloseIcon, PlusIcon } from '@feddit-core/ui/components/icons';
import { Input } from '@feddit-core/ui/components/input';
import { Notice } from '@feddit-core/ui/components/notice';
import { RadioGroup } from '@feddit-core/ui/components/radio-group';
import { Switch } from '@feddit-core/ui/components/switch';
import { Text } from '@feddit-core/ui/components/text';
import { TextField } from '@feddit-core/ui/components/text-field';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { Reorder, type Moved } from '@feddit-core/ui/motion/reorder';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { setResponseStatus } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { useRef, useState } from 'react';
import { translatePlural } from '../../../../i18n/translate.ts';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { forbidden, formSession, pageSession, principalOf, readForm, sameOrigin } from '../../../../server/auth.ts';
import { input } from '../../../../server/input.ts';
import { useRouteHydrated } from '../../../../shell/hydration.ts';
import { PageSection } from '../../../../shell/page-section.tsx';
import { adminPaths } from '../../../../shell/paths.ts';
import { SearchText } from '../../../auth/-route.ts';
import { areaPage } from '../../../../shell/area-page.ts';
import { adminPending } from '../../-pending.tsx';
import { adminHead } from '../../settings/-head.ts';
import { accessOf } from '../../settings/-access.ts';
import { AccessNotice } from '../../settings/-ui.tsx';
import { questionPath, starterOptions } from '../-questions.tsx';

// One sign-up question's page under Registration and invites (`new` adds one; `?starter=1` fills the
// new one in with the starter question). One plain form: Save posts it and goes back to the tab, or
// comes back here with ?error= and what was typed (`draft`). Options are rows like the community
// rules: one empty row at the end adds an option without scripts, and an option left empty is dropped;
// moving and removing rows needs scripts. Removing the question is a step of its own (?remove=1).

const Search = type({ 'starter?': SearchText, 'error?': SearchText, 'draft?': SearchText, 'remove?': SearchText });
const Body = type({ intent: "'save' | 'remove'" });
const REMOVE_STEP = 'question-remove-step';

const loadQuestion = createServerFn({ method: 'GET' })
  .validator(input(type('string')))
  .handler(async ({ data: id }) => {
    const session = await pageSession();
    if (!session) throw redirect({ to: '/auth/sign-in', search: { redirect: questionPath(id) } });
    const access = accessOf(session);
    if (access !== 'ok') {
      setResponseStatus(403);
      return { access } as const;
    }
    const [siteName, { host }] = await Promise.all([readSetting('site.name'), localHandles()]);
    const site = siteName || host;
    if (id === 'new') return { access, question: null, site } as const;
    const read = await adminSignupQuestion(principalOf(session.view), id);
    if (!read.ok) {
      setResponseStatus(read.reason === 'target.not_found' ? 404 : 403);
      return read.reason === 'target.not_found' ? ({ access, question: 'gone', site } as const) : ({ access: 'not-admin' } as const);
    }
    return { access, question: read.question, site } as const;
  });

/** The draft a form post holds: `options.<n>.label` with its `options.<n>.id` (empty for a new option). */
function draftOf(id: string | null, fields: Readonly<Record<string, string>>): SignupQuestionDraft {
  const options: SignupQuestionDraft['options'] = [];
  for (let n = 0; fields[`options.${n}.label`] !== undefined; n++)
    options.push({ id: fields[`options.${n}.id`] || null, label: fields[`options.${n}.label`] ?? '' });
  return {
    id,
    text: fields.text ?? '',
    kind: fields.kind === 'text' ? 'text' : 'choice',
    options,
    other: fields.other === 'on',
    required: fields.required === 'on',
    enabled: fields.enabled === 'on',
  };
}

export const Route = createFileRoute('/admin/registration/questions/$id')({
  validateSearch: Search,
  loader: ({ params }) => loadQuestion({ data: params.id }),
  head: adminHead('questions.page'),
  staticData: areaPage({ title: (t) => t('admin', 'questions.page') }),
  pendingComponent: adminPending('form'),
  component: QuestionPage,
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        if (!sameOrigin(request)) return forbidden();
        const path = questionPath(params.id);
        const { session, reply } = await formSession(request);
        if (!session) return reply({ redirect: `/auth/sign-in?redirect=${encodeURIComponent(path)}` });
        const fields = await readForm(request);
        const body = Body(fields);
        if (body instanceof type.errors) return reply({ redirect: `${path}?error=settings.invalid` });
        const principal = principalOf(session.view);
        const id = params.id === 'new' ? null : params.id;
        if (body.intent === 'remove' && id !== null) {
          const removed = await changeSignupQuestionsAs(principal, { op: 'remove', id });
          return reply({
            redirect: removed.ok
              ? `${adminPaths.registration}#questions-title`
              : `${path}?${new URLSearchParams({ error: removed.reason })}`,
          });
        }
        const saved = await changeSignupQuestionsAs(principal, { op: 'save', question: draftOf(id, fields) });
        if (saved.ok) return reply({ redirect: `${adminPaths.registration}#questions-title` });
        // What was typed comes back in one value, so the form shows it again without scripts.
        const draft = new URLSearchParams(Object.entries(fields).filter(([name]) => name !== 'intent'));
        return reply({ redirect: `${path}?${new URLSearchParams({ error: saved.reason, draft: draft.toString() })}` });
      },
    },
  },
});

type Translate = ReturnType<typeof useTranslate>['t'];
type Row = { key: number; id: string; label: string };
let nextKey = 0;

/** What the form starts with: what was typed (after a refusal), the question, the starter, or nothing. */
function initial(question: SignupQuestionAdmin | null, draft: string | undefined, starter: boolean, site: string, t: Translate) {
  if (draft !== undefined) {
    const fields = Object.fromEntries(new URLSearchParams(draft));
    const typed = draftOf(null, fields);
    return { ...typed, options: typed.options.map((option) => ({ id: option.id ?? '', label: option.label })) };
  }
  if (question) return question;
  if (starter)
    return {
      text: t('admin', 'questions.starter.text', { site }),
      kind: 'choice' as const,
      options: starterOptions.map((n) => ({ id: '', label: t('admin', `questions.starter.option.${n}`) })),
      other: true,
      required: false,
      enabled: true,
    };
  return { text: '', kind: 'choice' as const, options: [], other: false, required: false, enabled: true };
}

function QuestionPage() {
  const { t } = useTranslate();
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const { id } = Route.useParams();
  useRouteHydrated();
  if (data.access !== 'ok') return <AccessNotice access={data.access} />;
  const question = data.question === 'gone' ? null : data.question;
  const trail = (
    <Breadcrumbs
      aria-label={t('admin', 'questions.trail')}
      items={[
        { label: t('shell', 'admin.tab.registration'), href: adminPaths.registration },
        { label: question ? question.text : t('admin', 'questions.new') },
      ]}
    />
  );
  if (data.question === 'gone')
    return (
      <div className="adm-page">
        {trail}
        <Notice tone="warning">{t('admin', 'questions.gone')}</Notice>
      </div>
    );
  return (
    <div className="adm-page pb-sections">
      {trail}
      {search.error && (
        <Notice role="alert" tone="danger">
          {t(
            'admin',
            search.error === 'settings.invalid'
              ? 'questions.invalid'
              : search.error === 'signup.kind_fixed'
                ? 'questions.kindFixed'
                : 'questions.failed',
          )}
        </Notice>
      )}
      {search.remove && question ? (
        <RemoveStep question={question} />
      ) : (
        <QuestionForm
          key={search.draft ?? id}
          path={questionPath(id)}
          question={question}
          values={initial(question, search.draft, Boolean(search.starter), data.site, t)}
        />
      )}
    </div>
  );
}

function QuestionForm({
  path,
  question,
  values,
}: {
  path: string;
  question: SignupQuestionAdmin | null;
  values: ReturnType<typeof initial>;
}) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  // Answers given under one kind would be counted under the other, so the kind stays (core refuses a change too),
  // the question's own even when a refused draft came back with another.
  const fixedKind = question && question.answers > 0 ? question.kind : null;
  const kindFixed = fixedKind !== null;
  const [kind, setKind] = useState<SignupQuestionKind>(fixedKind ?? values.kind);
  // One empty row at the end adds an option before the page has hydrated (or without scripts).
  const [rows, setRows] = useState<Row[]>(() => [
    ...values.options.map((option) => ({ key: nextKey++, id: option.id, label: option.label })),
    ...(values.options.length < SIGNUP_OPTIONS_MAX ? [{ key: nextKey++, id: '', label: '' }] : []),
  ]);
  const list = useRef<HTMLOListElement>(null);
  const moved: Moved = useRef(null);
  const move = (index: number, by: -1 | 1) => {
    moved.current = () => [...(list.current?.children ?? [])].slice(index + by, index + by + 1);
    setRows((current) => {
      const next = [...current];
      const [row] = next.splice(index, 1);
      if (row) next.splice(index + by, 0, row);
      return next;
    });
  };
  // Without scripts both kinds' fields show (-admin.css); the server keeps the options only for a choice.
  const choice = !hydrated || kind === 'choice';
  const noScript = kind === 'choice' ? undefined : 'adm-no-script';
  return (
    <PageSection>
      <form className="pb-fields" method="post" action={path} aria-label={t('admin', 'questions.page')}>
        <Input.Input type="hidden" name="intent" value="save" />
        <TextField
          label={t('admin', 'questions.text')}
          name="text"
          defaultValue={values.text}
          maxLength={SIGNUP_QUESTION_TEXT_MAX}
          required
        />
        <div>
          <RadioGroup<SignupQuestionKind>
            label={t('admin', 'questions.kind')}
            // A disabled group posts nothing: the hidden field below carries the kind.
            name={kindFixed ? undefined : 'kind'}
            value={kind}
            onChange={setKind}
            disabled={kindFixed}
            options={[
              { value: 'choice', label: t('admin', 'questions.kind.choiceLabel') },
              { value: 'text', label: t('admin', 'questions.kind.textLabel', { max: SIGNUP_TEXT_ANSWER_MAX }) },
            ]}
          />
          {kindFixed && (
            <>
              <Input.Input type="hidden" name="kind" value={kind} />
              <Text as="p" size="sm" color="muted">
                {t('admin', 'questions.kind.fixed')}
              </Text>
            </>
          )}
        </div>
        {choice && (
          <div className={noScript ? `adm-options ${noScript}` : 'adm-options'} role="group" aria-labelledby="question-options">
            <Text as="p" variant="label" size="md" id="question-options">
              {t('admin', 'questions.options')}
            </Text>
            <Reorder order={rows.map(({ key }) => key).join(' ')} rows={() => list.current?.children} moved={moved}>
              <ol ref={list} className="adm-option-rows">
                {rows.map((row, index) => (
                  <li key={row.key}>
                    <TextField
                      label={t('admin', 'questions.option', { n: index + 1 })}
                      hideLabel
                      name={`options.${index}.label`}
                      value={row.label}
                      onChange={(label) =>
                        setRows((current) => current.map((other) => (other.key === row.key ? { ...other, label } : other)))
                      }
                      maxLength={SIGNUP_OPTION_LABEL_MAX}
                    />
                    <input type="hidden" name={`options.${index}.id`} value={row.id} />
                    <span className="adm-option-buttons">
                      <IconButton
                        variant="ghost"
                        size="sm"
                        disabled={!hydrated || index === 0}
                        onActivate={() => move(index, -1)}
                        aria-label={t('admin', 'questions.option.up', { n: index + 1 })}
                      >
                        <ArrowUp />
                      </IconButton>
                      <IconButton
                        variant="ghost"
                        size="sm"
                        disabled={!hydrated || index === rows.length - 1}
                        onActivate={() => move(index, 1)}
                        aria-label={t('admin', 'questions.option.down', { n: index + 1 })}
                      >
                        <ArrowDown />
                      </IconButton>
                      <IconButton
                        variant="danger-ghost"
                        size="sm"
                        disabled={!hydrated}
                        onActivate={() => setRows((current) => current.filter((other) => other.key !== row.key))}
                        aria-label={t('admin', 'questions.option.remove', { n: index + 1 })}
                      >
                        <CloseIcon />
                      </IconButton>
                    </span>
                  </li>
                ))}
              </ol>
            </Reorder>
            <div>
              <Button
                type="button"
                variant="neutral"
                size="sm"
                disabled={!hydrated || rows.length >= SIGNUP_OPTIONS_MAX}
                onActivate={() => setRows((current) => [...current, { key: nextKey++, id: '', label: '' }])}
              >
                <PlusIcon /> {t('admin', 'questions.option.add')}
              </Button>
            </div>
            <Text as="p" size="sm" color="muted">
              {t('admin', 'questions.options.hint', { max: SIGNUP_OPTIONS_MAX })}
            </Text>
          </div>
        )}
        {choice && (
          <Switch
            className={noScript}
            label={t('admin', 'questions.other')}
            description={t('admin', 'questions.other.hint', { max: SIGNUP_OTHER_MAX })}
            name="other"
            value="on"
            defaultSelected={values.other}
          />
        )}
        <Switch
          label={t('admin', 'questions.requiredLabel')}
          description={t('admin', 'questions.required.hint')}
          name="required"
          value="on"
          defaultSelected={values.required}
        />
        <Switch
          label={t('admin', 'questions.enabled')}
          description={t('admin', 'questions.enabled.hint')}
          name="enabled"
          value="on"
          defaultSelected={values.enabled}
        />
        <div className="adm-actions">
          <Text color="muted" size="sm">
            {t('admin', 'settings.save.hint')}
          </Text>
          {question && (
            <Button type="submit" form={REMOVE_STEP} variant="danger-ghost">
              {t('admin', 'questions.remove')}
            </Button>
          )}
          <Button type="submit" variant="primary">
            {t('admin', 'questions.save')}
          </Button>
        </div>
      </form>
      {question && (
        <form id={REMOVE_STEP} method="get" action={path} hidden>
          <Input.Input type="hidden" name="remove" value="1" />
        </form>
      )}
    </PageSection>
  );
}

/** Removing: a step of its own, since the answers go with the question. */
function RemoveStep({ question }: { question: SignupQuestionAdmin }) {
  const { t, locale } = useTranslate();
  const path = questionPath(question.id);
  return (
    <PageSection title={t('admin', 'questions.remove.title')}>
      <Text as="p" variant="label" size="md">
        {question.text}
      </Text>
      <Text as="p">
        {question.answers === 0
          ? t('admin', 'questions.remove.none')
          : translatePlural(locale, 'admin', 'questions.remove.body', question.answers)}
      </Text>
      <form method="post" action={path} className="adm-actions">
        <Input.Input type="hidden" name="intent" value="remove" />
        <ButtonLink href={path} variant="neutral">
          {t('admin', 'questions.cancel')}
        </ButtonLink>
        <Button type="submit" variant="danger">
          {t('admin', 'questions.remove')}
        </Button>
      </form>
    </PageSection>
  );
}
