import type { BotCheckAdminView } from '@feddit-core/core/identity/bot-check/config';
import { Badge } from '@feddit-core/ui/components/badge';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { type } from 'arktype';
import { translatePlural } from '../../../i18n/translate.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { adminPaths } from '../../../shell/paths.ts';
import { SearchText } from '../../auth/-route.ts';
import { areaPage } from '../../../shell/area-page.ts';
import { adminPending } from '../-pending.tsx';
import { AdminRow, AdminRows, Whole } from '../-rows.tsx';
import { adminHead } from '../settings/-head.ts';
import { AccessNotice, SectionTitle } from '../settings/-ui.tsx';
import { BotCheckBadge, botCheckState, providerName } from './-bot-check.tsx';
import { GoogleBadge, googleState, PrivacyReminder, RedirectUri } from './-google.tsx';
import { signInData } from './-load.ts';

// The Sign-in tab (pick B, 2026-12-13): the ways in, one row each. The email code is always
// on and a password is the member's choice, so both rows only inform; Google's row says its state
// and leads to its own page (google/index.tsx). While Google is not set up, what to do first sits
// under the rows: the redirect URI to register with Google. The bot check on sign-up has a section and
// row of its own, leading to its page (bot-check/index.tsx).

const Search = type({ 'removed?': SearchText });
const loadSignIn = createServerFn({ method: 'GET' }).handler(() => signInData(adminPaths.signIn));

export const Route = createFileRoute('/admin/sign-in/')({
  validateSearch: Search,
  loader: () => loadSignIn(),
  head: adminHead('signin.title'),
  staticData: areaPage({ title: (t) => t('admin', 'signin.title') }),
  pendingComponent: adminPending('list'),
  component: SignIn,
});

/** A Google client ID cut to its start: the rest is always .apps.googleusercontent.com. */
const shortId = (id: string) => id.replace(/\.apps\.googleusercontent\.com$/, '');

function SignIn() {
  const { t, locale } = useTranslate();
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  useRouteHydrated();
  if (data.access !== 'ok') return <AccessNotice access={data.access} />;
  const { google } = data;
  const state = googleState(google);
  const googlePage = `${adminPaths.signIn}/google`;
  return (
    <div className="adm-page">
      {search.removed && (
        <Notice role="status" tone="success">
          {t('admin', 'signin.google.removed')}
        </Notice>
      )}
      {(state === 'on' || state === 'server') && <PrivacyReminder />}
      <AdminRows label={t('admin', 'signin.ways')}>
        <AdminRow
          title={t('admin', 'signin.email')}
          status={<Badge tone="success">{t('admin', 'signin.email.state')}</Badge>}
          details={[t('admin', 'signin.email.detail')]}
        />
        <AdminRow
          title={t('admin', 'signin.password')}
          status={<Badge tone="neutral">{t('admin', 'signin.password.state')}</Badge>}
          details={[t('admin', 'signin.password.detail')]}
        />
        <AdminRow
          title={t('admin', 'signin.google')}
          status={<GoogleBadge state={state} />}
          details={
            state === 'none'
              ? // Links outlive removed credentials: say how many members still have one.
                google.linked > 0
                ? [translatePlural(locale, 'admin', 'signin.linked', google.linked)]
                : []
              : [
                  google.clientId ? (
                    <Whole key="id" full={google.clientId}>
                      <Text variant="mono" size="sm" color="muted">
                        {shortId(google.clientId)}
                      </Text>
                    </Whole>
                  ) : null,
                  translatePlural(locale, 'admin', 'signin.linked', google.linked),
                ]
          }
          end={
            <ButtonLink href={googlePage} size="sm" variant={state === 'none' ? 'primary' : 'neutral'}>
              {t('admin', state === 'none' ? 'signin.google.setUp' : 'signin.google.edit')}
            </ButtonLink>
          }
        />
      </AdminRows>
      <BotCheckSection botCheck={data.botCheck} />
      {state === 'none' && (
        <section className="adm-section" aria-labelledby="google-before">
          <SectionTitle id="google-before">{t('admin', 'signin.google.before')}</SectionTitle>
          <Text as="p">{t('admin', 'google.intro')}</Text>
          <RedirectUri uri={google.returnUri} />
        </section>
      )}
    </div>
  );
}

/** The bot check's row: its state, the provider, and where it asks. */
function BotCheckSection({ botCheck }: { botCheck: BotCheckAdminView }) {
  const { t } = useTranslate();
  const state = botCheckState(botCheck);
  const name = providerName(botCheck);
  return (
    <section className="adm-section" aria-labelledby="bot-check">
      <SectionTitle id="bot-check">{t('admin', 'signin.botCheck')}</SectionTitle>
      <AdminRows label={t('admin', 'signin.botCheck')}>
        <AdminRow
          title={t('admin', 'signin.botCheck')}
          status={<BotCheckBadge state={state} />}
          details={name ? [name, t('admin', 'signin.botCheck.where')] : []}
          end={
            <ButtonLink href={`${adminPaths.signIn}/bot-check`} size="sm" variant={state === 'none' ? 'primary' : 'neutral'}>
              {t('admin', state === 'none' ? 'signin.botCheck.setUp' : 'signin.botCheck.edit')}
            </ButtonLink>
          }
        />
      </AdminRows>
    </section>
  );
}
