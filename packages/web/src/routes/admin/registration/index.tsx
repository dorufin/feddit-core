import { putFlash, takeFlash } from '@feddit-core/core/identity/flash';
import { findLocalPerson, localHandles } from '@feddit-core/core/identity/handles';
import { createInviteAs, listInvites, lookupInvite, revokeInviteAs } from '@feddit-core/core/registration/invites';
import { storable } from '@feddit-core/core/storable';
import { adminRegistrationOverview } from '@feddit-core/core/registration/settings';
import { readSetting } from '@feddit-core/core/settings/read';
import { adminSignupQuestions, changeSignupQuestionsAs } from '@feddit-core/core/signup-questions/admin';
import { InviteCreateBody, type InviteRow, type InviteStatus } from '@feddit-core/schema/invite';
import { Badge, type BadgeTone } from '@feddit-core/ui/components/badge';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { BidiText, Handle } from '@feddit-core/ui/components/handle';
import { Input } from '@feddit-core/ui/components/input';
import { Link } from '@feddit-core/ui/components/link';
import { LinkedDisclosure } from '@feddit-core/ui/components/linked-disclosure';
import { Meter } from '@feddit-core/ui/components/meter';
import { Notice } from '@feddit-core/ui/components/notice';
import { Select } from '@feddit-core/ui/components/select';
import { Text } from '@feddit-core/ui/components/text';
import { TextField } from '@feddit-core/ui/components/text-field';
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { setResponseStatus } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { useState } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { forbidden, formSession, pageSession, principalOf, readForm, sameOrigin } from '../../../server/auth.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { PageSection } from '../../../shell/page-section.tsx';
import { adminPaths } from '../../../shell/paths.ts';
import { asFormError, errorKey } from '../../auth/-ui/errors.ts';
import { SearchText } from '../../auth/-route.ts';
import { useDate } from '../../auth/-ui/page.tsx';
import { Denial } from '../-denial.tsx';
import { accessOf } from '../settings/-access.ts';
import { areaPage } from '../../../shell/area-page.ts';
import { adminPending } from '../-pending.tsx';
import { AdminRow, AdminRows, Whole } from '../-rows.tsx';
import { takesOnce } from '../../../shell/kept-pages.ts';
import { useShownOnce } from '../../../shell/shown-once.ts';
import { QuestionsSection } from './-questions.tsx';
import { CreateAccount } from './create-account/-control.tsx';
import { rich } from '../../modlog/-ui/rich.tsx';

// `usedBy`: the invite whose "used by" list the server renders open, for its link without scripts.
const Search = type({ 'error?': SearchText, 'usedBy?': SearchText });
// The Registration tab: the registration line, the create form (a plain POST: 303 back here, or
// with ?error=<code>), the new invite's code shown once, and the invites table, whose Revoke
// buttons submit one form outside the table that names the invite by the button's value.
const Body = InviteCreateBody.and({ intent: "'create'" })
  .or({ intent: "'revoke'", invite: 'string.uuid' })
  .or({ intent: "'question-move'", question: 'string.uuid', direction: "'up' | 'down'" });

/** The flash (identity/flash.ts) that carries a new invite's code from the POST to this page, once. */
const CREATED = 'created-invite';

const loadRegistration = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await pageSession();
  if (!session) throw redirect({ to: '/auth/sign-in', search: { redirect: '/admin/registration' } });
  const { origin, handle } = await localHandles();
  const access = accessOf(session);
  // Signed in but not an admin whose session passed two-factor: the denial copy, answered as a 403 (as the other admin tabs do).
  if (access !== 'ok') {
    setResponseStatus(403);
    return { access } as const;
  }
  const principal = principalOf(session.view);
  const [registration, listed, questions, siteName] = await Promise.all([
    adminRegistrationOverview(principal),
    listInvites(principal),
    adminSignupQuestions(principal),
    readSetting('site.name'),
  ]);
  // Core checks admin standing again; a refusal here (two-factor turned off since) is the same denial.
  if (!registration.ok || !listed.ok || !questions.ok) {
    setResponseStatus(403);
    return { access: 'not-admin' } as const;
  }
  const code = await takeFlash(session.sessionId, CREATED);
  // The code of the invite just made, on the first view after making it and never again.
  const created = code ? { code, ...(await lookupInvite(code)) } : null;
  return {
    access,
    origin,
    me: handle(session.view.name).handle,
    registration: { enabled: registration.enabled, cap: registration.cap, accounts: registration.accounts },
    invites: listed.invites,
    created,
    questions: questions.questions,
    // The starter question names the site: its name, or its host while it has none.
    site: siteName || new URL(origin).host,
  } as const;
});

const days = { '7': 7, '30': 30, '90': 90, never: null } as const;

export const Route = createFileRoute('/admin/registration/')({
  validateSearch: Search,
  // Never fetched ahead or kept: its loader takes the one-time notice an action left (shell/kept-pages.ts).
  ...takesOnce,
  loader: { handler: () => loadRegistration(), staleReloadMode: 'blocking' },
  staticData: areaPage({ title: (t) => t('shell', 'admin.tab.registration') }),
  pendingComponent: adminPending('list'),
  component: Registration,
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!sameOrigin(request)) return forbidden();
        const { session, reply } = await formSession(request);
        if (!session) return reply({ redirect: '/auth/sign-in?redirect=%2Fadmin%2Fregistration' });
        const body = Body(await readForm(request));
        const back = { back: '/admin/registration' };
        if (body instanceof type.errors) return reply({ error: 'form.invalid', ...back });
        const principal = principalOf(session.view);
        if (body.intent === 'question-move') {
          const moved = await changeSignupQuestionsAs(principal, { op: 'move', id: body.question, direction: body.direction });
          if (!moved.ok) return reply({ error: asFormError(moved.reason) ?? 'generic', ...back });
          return reply({ redirect: '/admin/registration#questions-title' });
        }
        if (body.intent === 'revoke') {
          const revoked = await revokeInviteAs(principal, body.invite);
          if (!revoked.ok) return reply({ error: asFormError(revoked.reason) ?? 'generic', ...back });
          return reply({ redirect: '/admin/registration' });
        }
        const maxUses = Number(body.maxUses);
        // A label with a NUL, which the database cannot store (core's storable), is refused like a bad count.
        if (!Number.isInteger(maxUses) || maxUses < 1 || !storable.allows(body.label)) return reply({ error: 'form.invalid', ...back });
        // The referrer defaults to the admin; the chain then starts at them.
        const referrer = await findLocalPerson(body.referrer.trim() || session.view.name);
        if (!referrer) return reply({ error: 'target.not_found', ...back });
        const expiryDays = days[body.expires];
        const created = await createInviteAs(principal, {
          referrerId: referrer.id,
          label: body.label.trim() || null,
          maxUses,
          expiresAt: expiryDays === null ? null : new Date(Date.now() + expiryDays * 86_400_000),
        });
        if (!created.ok) return reply({ error: asFormError(created.reason) ?? 'generic', ...back });
        // The code is shown once, on the page this redirect opens, and never rides in its URL.
        await putFlash(session.sessionId, CREATED, created.code);
        return reply({ redirect: '/admin/registration' });
      },
    },
  },
});

const statusTone: Record<InviteStatus, BadgeTone> = {
  valid: 'success',
  expired: 'warning',
  exhausted: 'neutral',
  revoked: 'danger',
  unknown: 'neutral',
};

const path = '/admin/registration';
const revokeForm = 'revoke-invite';

function Registration() {
  const { t } = useTranslate();
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const router = useRouter();
  useRouteHydrated();
  const [created] = useShownOnce(data.access === 'ok' ? data.created : null);
  if (data.access !== 'ok')
    return (
      <div className="adm-page">
        <Denial
          access={data.access}
          copy={{
            needsTwoFactor: t('invites', 'admin.needsTwoFactor'),
            securityLink: t('invites', 'admin.securityLink'),
            notAdmin: t('invites', 'admin.notAdmin'),
          }}
        />
      </div>
    );
  const { registration } = data;
  const error = asFormError(search.error);
  const cap = t('invites', 'admin.cap', { count: registration.accounts, cap: registration.cap });
  return (
    <div className="adm-page pb-sections">
      <div className="adm-summary">
        <Text variant="label" size="md">
          {t('invites', 'admin.registration')}
        </Text>
        <Badge tone={registration.enabled ? 'success' : 'warning'}>
          {t('invites', registration.enabled ? 'admin.inviteOnly' : 'admin.paused')}
        </Badge>
        {registration.cap > 0 ? (
          <Meter label={cap} value={registration.accounts} maxValue={registration.cap} className="adm-meter" />
        ) : (
          <Text>{cap}</Text>
        )}
      </div>
      <div className="adm-line">
        <CreateAccount
          paused={!registration.enabled}
          origin={data.origin}
          // The count of accounts, read again.
          onMade={() => void router.invalidate()}
        />
        {/* The switch and the cap are changed in the admin settings. */}
        <ButtonLink href={adminPaths.settings} variant="neutral">
          {t('invites', 'admin.settingsLink')}
        </ButtonLink>
      </div>
      {error && (
        <Notice role="alert" tone="danger">
          {t('auth', errorKey(error))}
        </Notice>
      )}
      <QuestionsSection questions={data.questions} site={data.site} />
      <PageSection>
        <form method="post" action={path} aria-label={t('invites', 'admin.createLabel')} className="adm-create">
          <Input.Input type="hidden" name="intent" value="create" />
          <TextField label={t('invites', 'admin.label')} name="label" placeholder={t('invites', 'admin.labelPlaceholder')} />
          <TextField label={t('invites', 'admin.referrer')} name="referrer" defaultValue={`@${data.me}`} />
          <TextField
            label={t('invites', 'admin.maxUses')}
            name="maxUses"
            type="number"
            min={1}
            inputMode="numeric"
            defaultValue="1"
            required
          />
          <Select
            label={t('invites', 'admin.expires')}
            name="expires"
            defaultValue="30"
            items={[
              { id: '7', label: t('invites', 'admin.in7') },
              { id: '30', label: t('invites', 'admin.in30') },
              { id: '90', label: t('invites', 'admin.in90') },
              { id: 'never', label: t('invites', 'admin.never') },
            ]}
          />
          <Button type="submit" variant="primary" className="adm-create__submit">
            {t('invites', 'admin.create')}
          </Button>
        </form>
      </PageSection>
      {created && <CreatedInvite created={created} origin={data.origin} />}
      <InvitesList invites={data.invites} open={search.usedBy} />
    </div>
  );
}

/** The invite just made: its code and link, shown on this one view only, with a copy button. */
function CreatedInvite({ created, origin }: { created: { code: string; maxUses: number; expiresAt: string | null }; origin: string }) {
  const { t } = useTranslate();
  const date = useDate();
  const [copied, setCopied] = useState(false);
  const link = new URL(`/invite/${created.code}`, origin).href;
  return (
    <Notice
      role="status"
      tone="success"
      title={t('invites', 'admin.created')}
      action={
        <Button variant="neutral" size="sm" onActivate={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>
          {copied ? t('invites', 'admin.copied') : t('invites', 'admin.copyLink')}
        </Button>
      }
    >
      <Text as="p" size="sm">
        <Text variant="mono" data-testid="invite-code">
          {created.code}
        </Text>{' '}
        · {created.maxUses === 1 ? t('invites', 'admin.usesOne') : t('invites', 'admin.usesMany', { count: created.maxUses })} ·{' '}
        {created.expiresAt ? rich(t('invites', 'admin.expiresOn'), { date: date(created.expiresAt) }) : t('invites', 'admin.noExpiry')}
      </Text>
      <Text as="p" size="sm" className="adm-break">
        <Link href={link}>{link}</Link>
      </Text>
      <Text as="p" size="sm">
        {t('invites', 'admin.createdHint')}
      </Text>
    </Notice>
  );
}

/** `open`: the invite whose "used by" list the address asks to show. */
function InvitesList({ invites, open }: { invites: InviteRow[]; open: string | undefined }) {
  const { t } = useTranslate();
  const date = useDate();
  if (invites.length === 0) return <EmptyState title={t('invites', 'admin.empty')} />;
  return (
    <PageSection>
      {/* One form for every Revoke button: each submits it with its invite's id. */}
      <form id={revokeForm} method="post" action={path} hidden>
        <Input.Input type="hidden" name="intent" value="revoke" />
      </form>
      <AdminRows label={t('invites', 'admin.title')} className="adm-invites">
        {invites.map((invite) => (
          <AdminRow
            key={invite.id}
            title={invite.label ? <BidiText text={invite.label} /> : <Text color="muted">{t('invites', 'admin.noLabel')}</Text>}
            full={invite.label ?? undefined}
            status={<Badge tone={statusTone[invite.status]}>{t('invites', `admin.status.${invite.status}`)}</Badge>}
            details={[
              invite.referrer ? (
                <Whole key="referrer" full={`@${invite.referrer.handle}`}>
                  <Handle prefix="@" handle={invite.referrer.handle} />
                </Whole>
              ) : null,
              t('invites', 'admin.usesOf', { uses: invite.uses, max: invite.maxUses }),
              invite.expiresAt
                ? rich(t('invites', invite.status === 'expired' ? 'admin.expiredOn' : 'admin.expiresOn'), { date: date(invite.expiresAt) })
                : t('invites', 'admin.noExpiry'),
              invite.usedBy.length === 0 ? t('invites', 'admin.usedByNobody') : null,
            ]}
            end={
              invite.status === 'revoked' ? null : (
                <Button type="submit" form={revokeForm} name="invite" value={invite.id} variant="danger-neutral" size="sm">
                  {t('invites', 'admin.revoke')}
                </Button>
              )
            }
          >
            {invite.usedBy.length > 0 && (
              <LinkedDisclosure
                id={`used-by-${invite.id}`}
                title={
                  invite.usedBy.length === 1
                    ? t('invites', 'admin.usedByOne')
                    : t('invites', 'admin.usedByMany', { count: invite.usedBy.length })
                }
                openHref={`${path}?usedBy=${invite.id}#used-by-${invite.id}`}
                defaultExpanded={invite.id === open}
              >
                <ul className="adm-used-by">
                  {invite.usedBy.map((person) => (
                    <li key={person.handle}>
                      <span>
                        <Handle prefix="@" handle={person.handle} />{' '}
                        {person.deleted ? (
                          <Badge tone="neutral">{t('invites', 'admin.deleted')}</Badge>
                        ) : (
                          !person.emailVerified && <Badge tone="warning">{t('invites', 'admin.unverified')}</Badge>
                        )}
                      </span>
                      <Text size="sm" color="muted">
                        {date(person.usedAt)}
                      </Text>
                    </li>
                  ))}
                </ul>
              </LinkedDisclosure>
            )}
          </AdminRow>
        ))}
      </AdminRows>
    </PageSection>
  );
}
