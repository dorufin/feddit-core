import { signupAnswers } from '@feddit-core/core/signup-questions/admin';
import type { SignupAnswersSummary } from '@feddit-core/schema/signup-questions';
import { Breadcrumbs } from '@feddit-core/ui/components/breadcrumbs';
import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { FactList } from '@feddit-core/ui/components/fact-list';
import { Link } from '@feddit-core/ui/components/link';
import { Text } from '@feddit-core/ui/components/text';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { setResponseStatus } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { translatePlural } from '../../../../i18n/translate.ts';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { pageSession, principalOf } from '../../../../server/auth.ts';
import { input } from '../../../../server/input.ts';
import { useRouteHydrated } from '../../../../shell/hydration.ts';
import { PageSection } from '../../../../shell/page-section.tsx';
import { adminPaths } from '../../../../shell/paths.ts';
import { SearchText } from '../../../auth/-route.ts';
import { useDate } from '../../../auth/-ui/page.tsx';
import { areaPage } from '../../../../shell/area-page.ts';
import { adminPending } from '../../-pending.tsx';
import { adminHead } from '../../settings/-head.ts';
import { accessOf } from '../../settings/-access.ts';
import { AccessNotice } from '../../settings/-ui.tsx';
import { answersPath } from '../-questions.tsx';
import { rich } from '../../../modlog/-ui/rich.tsx';

// The sign-up answers, under Registration and invites: per question, how many chose each option, and
// what people typed, in no meaningful order and with nothing that says who or when. `?all=<id>`
// lists every typed answer of one question.

const Search = type({ 'all?': SearchText });

const loadAnswers = createServerFn({ method: 'GET' })
  .validator(input(type({ 'all?': 'string' })))
  .handler(async ({ data }) => {
    const session = await pageSession();
    if (!session) throw redirect({ to: '/auth/sign-in', search: { redirect: answersPath } });
    const access = accessOf(session);
    if (access !== 'ok') {
      setResponseStatus(403);
      return { access } as const;
    }
    const read = await signupAnswers(principalOf(session.view), data.all);
    if (!read.ok) {
      setResponseStatus(403);
      return { access: 'not-admin' } as const;
    }
    return { access, answers: read.answers } as const;
  });

export const Route = createFileRoute('/admin/registration/answers/')({
  validateSearch: Search,
  loaderDeps: ({ search }) => ({ all: search.all }),
  loader: ({ deps }) => loadAnswers({ data: deps.all ? { all: deps.all } : {} }),
  head: adminHead('answers.title'),
  staticData: areaPage({ title: (t) => t('admin', 'answers.title') }),
  pendingComponent: adminPending('list'),
  component: AnswersPage,
});

function AnswersPage() {
  const { t } = useTranslate();
  const data = Route.useLoaderData();
  useRouteHydrated();
  if (data.access !== 'ok') return <AccessNotice access={data.access} />;
  return (
    <div className="adm-page pb-sections">
      <Breadcrumbs
        aria-label={t('admin', 'questions.trail')}
        items={[{ label: t('shell', 'admin.tab.registration'), href: adminPaths.registration }, { label: t('admin', 'answers.title') }]}
      />
      <Text as="p" size="sm" color="muted">
        {t('admin', 'answers.anonymous')}
      </Text>
      {data.answers.length === 0 ? (
        <EmptyState title={t('admin', 'answers.none')} />
      ) : (
        data.answers.map((summary) => <QuestionAnswers key={summary.question.id} summary={summary} />)
      )}
    </div>
  );
}

function QuestionAnswers({ summary }: { summary: SignupAnswersSummary }) {
  const { t, locale } = useTranslate();
  const date = useDate();
  const { question } = summary;
  const id = `answers-${question.id}`;
  const answers = translatePlural(locale, 'admin', 'questions.answers', summary.answered);
  const share = (n: number) => (summary.answered === 0 ? '' : ` · ${Math.round((n / summary.answered) * 100)}%`);
  const counts = [
    ...summary.counts.map((count) => ({
      key: count.id,
      label: count.label || t('auth', 'questions.other'),
      value: `${count.n}${share(count.n)}`,
    })),
    ...(summary.removed > 0
      ? [{ key: 'removed', label: t('admin', 'answers.removed'), value: `${summary.removed}${share(summary.removed)}` }]
      : []),
  ];
  return (
    <PageSection
      id={id}
      title={question.text}
      hint={
        summary.skipped > 0
          ? rich(t('admin', 'answers.sinceSkipped', { answers, skipped: summary.skipped }), { date: date(question.createdAt) })
          : rich(t('admin', 'answers.since', { answers }), { date: date(question.createdAt) })
      }
    >
      {counts.length > 0 && <FactList items={counts} />}
      {summary.textCount > 0 && (
        <>
          {question.kind === 'choice' && (
            <Text as="h3" variant="label" size="sm">
              {t('admin', 'answers.otherWords')}
            </Text>
          )}
          <ul className="adm-words pb-section__rows" aria-label={t('admin', 'answers.typed')}>
            {summary.texts.map((text, index) => (
              <li key={index}>
                <Text size="sm">{text}</Text>
              </li>
            ))}
          </ul>
          {summary.texts.length < summary.textCount && (
            <Text as="p" size="sm">
              <Link href={`${answersPath}?${new URLSearchParams({ all: question.id })}#${id}`}>
                {t('admin', 'answers.showAll', { count: summary.textCount })}
              </Link>
            </Text>
          )}
        </>
      )}
    </PageSection>
  );
}
