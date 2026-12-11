import { auth, authErrorCode } from '@feddit-core/core/identity/auth';
import { localHandles, loginEmail } from '@feddit-core/core/identity/handles';
import { readEmailChallenge } from '@feddit-core/core/identity/proof';
import { attempt } from '@feddit-core/core/identity/throttle';
import { Button } from '@feddit-core/ui/components/button';
import { Input } from '@feddit-core/ui/components/input';
import { Link } from '@feddit-core/ui/components/link';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { useTranslate } from '../../i18n/use-translate.ts';
import { clientIp, forbidden, forwardedHeaders, PRIVATE_NO_STORE, readForm, respond, safeRedirect, sameOrigin } from '../../server/auth.ts';
import { useRouteHydrated } from '../../shell/hydration.ts';
import { ownHeader } from '../../shell/view-header.tsx';
import { authHead, SearchText, withQuery } from './-route.ts';
import { asFormError } from './-ui/errors.ts';
import { AuthForm, Field, Hidden } from './-ui/form.tsx';
import { AuthPage, FormActions } from './-ui/page.tsx';

// via=check: opened from Check your email, which shows what was typed there instead of the field.
const Search = type({ 'error?': SearchText, 'redirect?': SearchText, 'reset?': SearchText, 'via?': SearchText });
const Body = type({ identifier: 'string', password: 'string', 'redirect?': 'string', 'via?': 'string' });

/** What was typed on the sign-in page, when this browser came from Check your email; null otherwise. */
const loadTyped = createServerFn({ method: 'GET' }).handler(async () => {
  setResponseHeader('cache-control', PRIVATE_NO_STORE);
  const challenge = await readEmailChallenge(getRequest().headers);
  return { typed: challenge?.purpose === 'sign-in' ? challenge.input : null };
});

// Signing in with a password, behind "Use your password" on the sign-in page and "Use your password instead" on
// Check your email. From Check your email (via=check) it shows what was typed there with a Change link, and the
// password; otherwise (the sign-in page, a password manager, a bookmark, after a reset) it asks for the address or
// handle too.
export const Route = createFileRoute('/auth/password')({
  validateSearch: Search,
  loader: () => loadTyped(),
  head: authHead,
  staticData: ownHeader,
  component: Password,
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!sameOrigin(request)) return forbidden();
        const body = Body(await readForm(request));
        if (body instanceof type.errors) return respond(request, { error: 'form.invalid', back: '/auth/password' });
        const failed = { error: 'credentials.invalid', back: '/auth/password', keep: { redirect: body.redirect, via: body.via } } as const;
        // No address is longer; a longer identifier would make a throttle key too large for its index.
        if (body.identifier.length > 320) return respond(request, failed);
        const email = await loginEmail(body.identifier);
        // Counted by address and by account (or what was typed, when no account matches); a
        // success is refunded, so only wrong passwords use the budget.
        const counted = await attempt('sign-in', { ip: clientIp(request), id: email ?? body.identifier });
        if (!counted.allowed) return respond(request, { ...failed, error: 'rate.limited' });
        if (!email) return respond(request, failed);
        try {
          const { headers, response } = await (
            await auth()
          ).api.signInEmail({
            body: { email, password: body.password, rememberMe: true },
            headers: forwardedHeaders(request),
            returnHeaders: true,
          });
          await counted.refund();
          const cookies = headers.getSetCookie();
          const next = safeRedirect(body.redirect, (await localHandles()).origin);
          // Two-factor accounts get a short-lived two-factor cookie instead of a session.
          if ('twoFactorRedirect' in response && response.twoFactorRedirect)
            return respond(request, { redirect: `/auth/two-factor?redirect=${encodeURIComponent(next)}`, cookies });
          return respond(request, { redirect: next, cookies });
        } catch (error) {
          if (authErrorCode(error) === undefined) throw error;
          return respond(request, failed);
        }
      },
    },
  },
});

function Password() {
  const { t } = useTranslate();
  const search = Route.useSearch();
  const loaded = Route.useLoaderData();
  const typed = search.via === 'check' ? loaded.typed : null;
  useRouteHydrated();
  const signIn = withQuery('/auth/sign-in', { redirect: search.redirect });
  return (
    <AuthPage title={t('auth', 'signIn.title')}>
      <AuthForm action="/auth/password" label={t('auth', 'signIn.title')} error={asFormError(search.error)} className="auth-form">
        {search.reset && <Notice tone="success">{t('auth', 'signIn.resetDone')}</Notice>}
        {search.redirect && <Hidden name="redirect" value={search.redirect} />}
        {/* A refusal comes back here still showing what was typed. */}
        {typed !== null && <Hidden name="via" value="check" />}
        {typed === null ? (
          <Field
            label={t('auth', 'signIn.identifier')}
            name="identifier"
            type="text"
            required
            autoComplete="username"
            placeholder={t('auth', 'signIn.identifierPlaceholder')}
          />
        ) : (
          <div className="auth-who">
            {/* Posted, and visually hidden rather than a hidden input, so a password manager pairs it with the password. */}
            <Input.Input
              type="text"
              name="identifier"
              value={typed}
              readOnly
              tabIndex={-1}
              aria-hidden
              autoComplete="username"
              className="auth-visually-hidden"
            />
            <Text variant="label" size="md">
              {typed}
            </Text>
            <Text size="sm">
              <Link href={signIn}>{t('auth', 'password.change')}</Link>
            </Text>
          </div>
        )}
        <Field
          label={t('auth', 'signIn.password')}
          name="password"
          type="password"
          required
          autoComplete="current-password"
          aside={
            <Text size="sm">
              <Link href="/auth/reset">{t('auth', 'signIn.forgot')}</Link>
            </Text>
          }
        />
        <FormActions
          aside={
            <Text as="p" size="sm">
              <Link href={typed === null ? signIn : withQuery('/auth/check', { redirect: search.redirect })}>
                {t('auth', 'password.emailCode')}
              </Link>
            </Text>
          }
        >
          <Button type="submit" variant="primary">
            {t('auth', 'signIn.submit')}
          </Button>
        </FormActions>
      </AuthForm>
    </AuthPage>
  );
}
