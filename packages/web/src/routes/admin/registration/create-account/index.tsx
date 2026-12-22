import { takeFlash } from '@feddit-core/core/identity/flash';
import { localHandles } from '@feddit-core/core/identity/handles';
import { adminRegistrationOverview } from '@feddit-core/core/registration/settings';
import { Breadcrumbs } from '@feddit-core/ui/components/breadcrumbs';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { setResponseStatus } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { useState } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { pageSession, principalOf } from '../../../../server/auth.ts';
import { areaPage } from '../../../../shell/area-page.ts';
import { useRouteHydrated } from '../../../../shell/hydration.ts';
import { takesOnce } from '../../../../shell/kept-pages.ts';
import { PageSection } from '../../../../shell/page-section.tsx';
import { adminPaths } from '../../../../shell/paths.ts';
import { headTitle } from '../../../../shell/title.ts';
import { SearchText } from '../../../auth/-route.ts';
import { asFormError, type FormError } from '../../../auth/-ui/errors.ts';
import { adminPending } from '../../-pending.tsx';
import { accessOf } from '../../settings/-access.ts';
import { AccessNotice } from '../../settings/-ui.tsx';
import { AccountFields, CopyMessage, CreatedTitle, messageFor, refusal } from './-form.tsx';
import { handleCreateAccountPost, OUTCOME, Outcome } from './-post.ts';
import { type Created, createAccountPath, refusedField, type Typed } from './-shared.ts';

// Create account as a page of its own under Registration and invites, where the tab's button leads without
// scripts: one plain form that posts here and comes back (-post.ts) with the account made, or with the refusal
// and what was typed. Both are shown on that one view only.

const Search = type({ 'error?': SearchText });

const loadCreateAccount = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await pageSession();
  if (!session) throw redirect({ to: '/auth/sign-in', search: { redirect: createAccountPath } });
  const access = accessOf(session);
  if (access !== 'ok') {
    setResponseStatus(403);
    return { access } as const;
  }
  const registration = await adminRegistrationOverview(principalOf(session.view));
  if (!registration.ok) {
    setResponseStatus(403);
    return { access: 'not-admin' } as const;
  }
  const flash = await takeFlash(session.sessionId, OUTCOME);
  const { origin } = await localHandles();
  return { access, origin, paused: !registration.enabled, outcome: flash ? Outcome.assert(JSON.parse(flash)) : null } as const;
});

export const Route = createFileRoute('/admin/registration/create-account/')({
  validateSearch: Search,
  // Never fetched ahead or kept: its loader takes what the post left, once.
  ...takesOnce,
  loader: { handler: () => loadCreateAccount(), staleReloadMode: 'blocking' },
  head: (context) => ({ meta: headTitle(context, 'invites', 'account.create') }),
  staticData: areaPage({ title: (t) => t('invites', 'account.create') }),
  pendingComponent: adminPending('form'),
  component: CreateAccountPage,
  server: { handlers: { POST: ({ request }) => handleCreateAccountPost(request) } },
});

function CreateAccountPage() {
  const { t } = useTranslate();
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  useRouteHydrated();
  if (data.access !== 'ok') return <AccessNotice access={data.access} />;
  const { origin, paused, outcome } = data;
  return (
    <div className="adm-page pb-sections">
      <Breadcrumbs
        aria-label={t('admin', 'questions.trail')}
        items={[{ label: t('shell', 'admin.tab.registration'), href: adminPaths.registration }, { label: t('invites', 'account.create') }]}
      />
      {outcome && 'created' in outcome ? (
        <CreatedAccount created={outcome.created} origin={origin} />
      ) : (
        <CreateForm paused={paused} typed={outcome?.typed} refused={asFormError(outcome?.error ?? search.error)} />
      )}
    </div>
  );
}

function CreateForm({ paused, typed, refused }: { paused: boolean; typed: Typed | undefined; refused: FormError | undefined }) {
  const { t } = useTranslate();
  const [error, setError] = useState(refused);
  return (
    <PageSection>
      <form method="post" action={createAccountPath} className="adm-account" aria-label={t('invites', 'account.create')}>
        {error && !refusedField(error) && (
          <Notice role="alert" tone="danger">
            {refusal(t, error)}
          </Notice>
        )}
        <AccountFields paused={paused} typed={typed} error={error} onCorrected={() => setError(undefined)} />
        <div className="adm-actions">
          <ButtonLink href={adminPaths.registration} variant="neutral">
            {t('admin', 'questions.cancel')}
          </ButtonLink>
          <Button type="submit" variant="primary">
            {t('invites', 'account.create')}
          </Button>
        </div>
      </form>
    </PageSection>
  );
}

/** Who was made and what to tell them. Copying needs scripts, so without them the message itself is there to select. */
function CreatedAccount({ created, origin }: { created: Created; origin: string }) {
  const { t } = useTranslate();
  const { host } = new URL(origin);
  const message = messageFor(t, created, origin);
  return (
    <>
      <Notice
        role="status"
        tone="success"
        title={<CreatedTitle created={created} origin={origin} />}
        action={
          <span className="adm-needs-script">
            <CopyMessage message={message} size="sm" />
          </span>
        }
      >
        {t('invites', 'account.next', { host })}
      </Notice>
      <noscript>
        <Text as="p" className="adm-break">
          {message}
        </Text>
      </noscript>
      <div className="adm-line">
        <ButtonLink href={adminPaths.registration} variant="primary">
          {t('invites', 'account.done')}
        </ButtonLink>
      </div>
    </>
  );
}
