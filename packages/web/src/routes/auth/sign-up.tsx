import { botCheckPage, verifyBotCheck } from '@feddit-core/core/identity/bot-check/config';
import type { BotCheckClient } from '@feddit-core/core/identity/bot-check/provider';
import { googleEnabled } from '@feddit-core/core/identity/google';
import { localHandles } from '@feddit-core/core/identity/handles';
import { requestEmailProof } from '@feddit-core/core/identity/proof';
import { readSetting } from '@feddit-core/core/settings/read';
import { Email } from '@feddit-core/schema/identity';
import { Button } from '@feddit-core/ui/components/button';
import { Link } from '@feddit-core/ui/components/link';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { useTranslate } from '../../i18n/use-translate.ts';
import { ageGated, clientIp, forbidden, PRIVATE_NO_STORE, readForm, respond, sameOrigin } from '../../server/auth.ts';
import { reportOnlyPolicy } from '../../server/headers.ts';
import { useRouteHydrated } from '../../shell/hydration.ts';
import { takesOnce } from '../../shell/kept-pages.ts';
import { ownHeader } from '../../shell/view-header.tsx';
import { authHead, SearchText, withQuery } from './-route.ts';
import { BotCheckLine, BotCheckNoScript, BotCheckSlot, useBotCheck } from './-ui/bot-check.tsx';
import { asFormError } from './-ui/errors.ts';
import { AuthForm, Field, Hidden } from './-ui/form.tsx';
import { GoogleDoor } from './-ui/google-button.tsx';
import { AuthPage, FormActions } from './-ui/page.tsx';
import { UnderSixteen } from './-ui/under-16.tsx';

const Search = type({ 'error?': SearchText, 'invite?': SearchText });
/** `bot-check-token`: the provider's token (core TOKEN_FIELD), added by the bot check once hydrated. */
const Body = type({ email: 'string', 'invite?': 'string', 'bot-check-token?': 'string' });

const loadSignUp = createServerFn({ method: 'GET' }).handler(async () => {
  // Per browser (the age gate): the server function's own reply, on a client-side navigation, too.
  setResponseHeader('cache-control', PRIVATE_NO_STORE);
  const { host } = await localHandles();
  // An under-16 answer blocks this browser for 24 hours (server/auth.ts).
  if (ageGated(getRequest())) return { host, blocked: true, paused: false, google: false, check: null, unavailable: false };
  // Registration switched off (admin Settings): said up front, before anyone types an address. Finish your
  // account still refuses on its own (register, site.disabled), for a sign-up already under way.
  if (!(await readSetting('registration.enabled')))
    return { host, blocked: false, paused: true, google: false, check: null, unavailable: false };
  // The bot check (core identity/bot-check/): its client setup, and its provider's hosts in this page's CSP.
  // One that is on but cannot run refuses email sign-up, so the page offers no email form (unavailable).
  const [google, botCheck] = await Promise.all([googleEnabled(), botCheckPage()]);
  if (botCheck === 'broken') return { host, blocked: false, paused: false, google, check: null, unavailable: true };
  if (botCheck) setResponseHeader('content-security-policy-report-only', reportOnlyPolicy(botCheck.csp));
  return { host, blocked: false, paused: false, google, check: botCheck?.client ?? null, unavailable: false };
});

// Sign up, B (email first): Continue with Google, or an address and Continue, which goes on to Check your email.
// Either only proves the address; Finish your account (finish.tsx) asks for the handle, the date of birth, the
// terms and the invite. An invite the page came with (?invite=, from the invite page) rides along to Finish.
export const Route = createFileRoute('/auth/sign-up')({
  // Never fetched ahead or kept: what it shows depends on this browser's age gate, which Finish your account can set.
  ...takesOnce,
  validateSearch: Search,
  loader: () => loadSignUp(),
  head: authHead,
  staticData: ownHeader,
  component: SignUp,
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!sameOrigin(request)) return forbidden();
        if (ageGated(request)) return respond(request, { redirect: '/auth/sign-up' });
        const body = Body(await readForm(request));
        if (body instanceof type.errors) return respond(request, { error: 'form.invalid', back: '/auth/sign-up' });
        const invite = body.invite?.trim() || undefined;
        // An address first, so the provider is never asked about one that could not sign up (as requestEmailProof checks it).
        const email = body.email.trim();
        if (email.length > 320 || !Email.allows(email))
          return respond(request, { error: 'email.invalid', back: '/auth/sign-up', keep: { invite } });
        // Before any mail: a check that is on must pass here (within its budget, counted before the provider is
        // asked), and the challenge records that it did (core proof.ts).
        const checked = await verifyBotCheck({
          token: body['bot-check-token'] ?? '',
          email,
          ip: clientIp(request),
          userAgent: request.headers.get('user-agent'),
        });
        if (!checked.ok) return respond(request, { error: checked.reason, back: '/auth/sign-up', keep: { invite } });
        const sent = await requestEmailProof(
          { input: body.email, ip: clientIp(request), purpose: 'sign-up', invite },
          { botChecked: checked.checked },
        );
        if (!sent.ok) return respond(request, { error: sent.reason, back: '/auth/sign-up', keep: { invite } });
        return respond(request, { redirect: withQuery('/auth/check', { invite }), cookies: sent.cookies });
      },
    },
  },
});

function SignUp() {
  const { t } = useTranslate();
  const data = Route.useLoaderData();
  useRouteHydrated();
  return (
    <AuthPage title={t('auth', data.blocked ? 'under16.title' : 'signUp.title')} state={data.paused ? 'paused' : undefined}>
      {data.blocked ? (
        <UnderSixteen host={data.host} />
      ) : data.paused ? (
        <Paused />
      ) : data.unavailable ? (
        <Unavailable google={data.google} />
      ) : (
        <SignUpDoor google={data.google} check={data.check} />
      )}
    </AuthPage>
  );
}

/** Registration is off: the page says so in place of the form, with the ways on (sign in, the feeds). */
function Paused() {
  const { t } = useTranslate();
  return (
    <div className="auth-form">
      <Notice tone="warning" role="status">
        {t('auth', 'paused.body')}
      </Notice>
      <Text as="p" size="sm" color="muted">
        {t('auth', 'signUp.haveAccount')} <Link href="/auth/sign-in">{t('auth', 'signUp.signIn')}</Link>
      </Text>
      <Text as="p" size="sm">
        <Link href="/">{t('auth', 'paused.back')}</Link>
      </Text>
    </div>
  );
}

/** A bot check is on but cannot run: Continue with Google (not checked), and a notice in place of the email form. */
function Unavailable({ google }: { google: boolean }) {
  const { t } = useTranslate();
  const search = Route.useSearch();
  return (
    <div className="auth-form">
      {google && <GoogleDoor label={t('auth', 'signIn.google')} or={t('auth', 'signIn.or')} invite={search.invite} />}
      <Notice tone="warning" role="status">
        {t('auth', 'botCheck.unavailable')}
      </Notice>
      <Text as="p" size="sm" color="muted">
        {t('auth', 'signUp.haveAccount')} <Link href="/auth/sign-in">{t('auth', 'signUp.signIn')}</Link>
      </Text>
    </div>
  );
}

/**
 * Continue with Google, then the email form. While a bot check is on, the form carries its provider's widget
 * above Continue and the provider's line under it, and without JavaScript a notice takes the form's place
 * (the check cannot run); Google is not checked.
 */
function SignUpDoor({ google, check }: { google: boolean; check: BotCheckClient | null }) {
  const { t } = useTranslate();
  const search = Route.useSearch();
  const bot = useBotCheck(check);
  const haveAccount = (
    <Text as="p" size="sm" color="muted">
      {t('auth', 'signUp.haveAccount')} <Link href="/auth/sign-in">{t('auth', 'signUp.signIn')}</Link>
    </Text>
  );
  return (
    <div className="auth-form">
      {google && <GoogleDoor label={t('auth', 'signIn.google')} or={t('auth', 'signIn.or')} invite={search.invite} />}
      {check && <BotCheckNoScript>{haveAccount}</BotCheckNoScript>}
      <AuthForm
        action="/auth/sign-up"
        label={t('auth', 'signUp.title')}
        error={asFormError(search.error)}
        className={check ? 'auth-form auth-needs-js' : 'auth-form'}
        {...(check && { beforeSend: bot.beforeSend, onRefused: bot.onRefused })}
      >
        {search.invite && <Hidden name="invite" value={search.invite} />}
        <Field
          label={t('auth', 'signUp.email')}
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          hint={t('auth', 'signUp.emailHint')}
        />
        {check && <BotCheckSlot container={bot.container} />}
        <FormActions aside={haveAccount}>
          <Button type="submit" variant="primary">
            {t('auth', 'signUp.continue')}
          </Button>
        </FormActions>
        {check && <BotCheckLine notice={check.notice} />}
      </AuthForm>
    </div>
  );
}
