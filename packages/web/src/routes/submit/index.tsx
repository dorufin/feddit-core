import { Link } from '@feddit-core/ui/components/link';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { createFileRoute, getRouteApi, redirect, useRouter } from '@tanstack/react-router';
import { type } from 'arktype';
import { useEffect } from 'react';
import { DEFAULT_LOCALE } from '../../i18n/negotiate.ts';
import { translate } from '../../i18n/translate.ts';
import { useTranslate } from '../../i18n/use-translate.ts';
import { clientIp, forbidden, formSession, privateResponses, principalOf, sameOrigin } from '../../server/auth.ts';
import { useRouteHydrated } from '../../shell/hydration.ts';
import { loadComposer } from './-load.ts';
import { answer, parseSubmission, readSubmission, submit } from './-submit.ts';
import { asComposerError } from './-types.ts';
import { Composer } from './-ui/composer.tsx';
import submitCss from './-ui/submit.css?url';
import detailsCss from '../c/-ui/details.css?url';
import { ownTitle } from '../../shell/title.ts';
import { ownHeader, PageHeader } from '../../shell/view-header.tsx';

// /submit: Create post (composer-page), in the community `?community=` names, filled in from the post ?crosspost=<postId>,
// and with ?edit=<postId> the author's edit form. The form is plain: it posts here and works without JavaScript.

const root = getRouteApi('__root__');

/** A search value as a string: the router parses ?a=1 into a number. */
const SearchText = type('string | number').pipe((value) => String(value));
/**
 * A post limit refusal's minutes: the router parses ?minutes=2 into a number, kept as one so the address stays
 * as the server wrote it. Anything but a whole number up to an hour is dropped.
 */
const Minutes = type('unknown').pipe((value) =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 60 ? value : undefined,
);
const Search = type({
  'edit?': SearchText,
  'community?': SearchText,
  'error?': SearchText,
  'minutes?': Minutes,
  'flash?': SearchText,
  'crosspost?': SearchText,
});

export const Route = createFileRoute('/submit/')({
  validateSearch: Search,
  loaderDeps: ({ search }) => ({ edit: search.edit, community: search.community, flash: search.flash, crosspost: search.crosspost }),
  loader: async ({ deps, parentMatchPromise }) => {
    const [data, root] = await Promise.all([loadComposer({ data: deps }), parentMatchPromise]);
    if (data.status === 'unavailable' && data.reason === 'signed-out') {
      // Back to the form itself after signing in; a refusal's message and words belong to the person who was refused.
      const form = new URLSearchParams();
      if (deps.edit !== undefined) form.set('edit', deps.edit);
      if (deps.community !== undefined) form.set('community', deps.community);
      if (deps.crosspost !== undefined) form.set('crosspost', deps.crosspost);
      throw redirect({ to: '/auth/sign-in', search: { redirect: form.size > 0 ? `/submit?${form}` : '/submit' } });
    }
    // The page title follows the shell's convention (shell/title.ts); an edit has its own name.
    const locale = root.loaderData?.locale ?? DEFAULT_LOCALE;
    const name = translate(locale, 'composer', deps.edit === undefined ? 'title.create' : 'title.edit');
    return { ...data, title: `${name} \u00b7 ${root.loaderData?.shell.siteName ?? ''}` };
  },
  staticData: ownHeader,
  head: (context) => ({
    meta: ownTitle(context, context.loaderData?.title),
    links: [detailsCss, submitCss].map((href) => ({ rel: 'stylesheet', href })),
  }),
  component: Submit,
  // The page is personal: never from a shared cache (server/auth.ts).
  server: {
    middleware: [privateResponses],
    handlers: {
      POST: async ({ request }) => {
        if (!sameOrigin(request)) return forbidden();
        const { session } = await formSession(request);
        const cookies = session?.setCookies ?? [];
        const read = await readSubmission(request);
        const back = {
          viewer: session?.view.actorId ?? null,
          edit: read.ok ? (read.fields.edit ?? null) : null,
          fields: read.ok ? read.fields : null,
        };
        if (!session) return answer(request, cookies, { ok: false, error: 'auth.required' }, back);
        if (!read.ok) return answer(request, cookies, read, back);
        const parsed = parseSubmission(read.fields, read.image);
        if (typeof parsed === 'string') return answer(request, cookies, { ok: false, error: parsed }, back);
        const { view } = session;
        const outcome = await submit(
          { principal: principalOf(view), viewer: { actorId: view.actorId, siteRole: view.siteRole }, ip: clientIp(request) },
          parsed,
        );
        return answer(request, cookies, outcome, back);
      },
    },
  },
});

function Submit() {
  const { t } = useTranslate();
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  // Who the shell is showing: another tab changing the account reloads the root data (shell/viewer-sync.ts).
  const viewer = root.useLoaderData({ select: ({ session }) => session?.actorId ?? '' });
  // The router can draw what it kept for the person before first, and refresh it behind the page: never their form.
  const another = data.status === 'ready' && data.actorId !== viewer;
  const router = useRouter();
  useEffect(() => {
    // Or the shell is the one behind: both are asked for again.
    if (another) void router.invalidate();
  }, [another, router]);
  useRouteHydrated();
  const editing = search.edit !== undefined;
  // The page's name in the frame's bar, then its form flat in the centre column (Commons' Create post).
  const header = <PageHeader title={editing ? t('composer', 'title.edit') : t('composer', 'title.create')} />;
  if (data.status === 'unavailable')
    return (
      <main className="pb-page cmp-page cmp-page__body">
        {header}
        <Notice tone="danger" role="alert">
          {t('composer', `unavailable.${data.reason}`)}
        </Notice>
        <Text as="p">
          <Link href="/">{t('composer', 'back')}</Link>
        </Text>
      </main>
    );
  if (another)
    return (
      <main className="pb-page cmp-page" aria-busy="true">
        {header}
      </main>
    );
  return (
    <Composer
      // Another person, a different post (or none), one to cross-post, or the words kept from another refusal, is a different form.
      key={`${viewer}:${data.edit?.id ?? 'new'}:${search.flash ?? ''}:${search.crosspost ?? ''}`}
      data={data}
      header={header}
      error={asComposerError(search.error)}
      minutes={search.minutes}
    />
  );
}
