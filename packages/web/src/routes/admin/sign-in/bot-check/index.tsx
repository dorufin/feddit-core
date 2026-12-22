import { changeBotCheckAs, type BotCheckAdminView } from '@feddit-core/core/identity/bot-check/config';
import { valueOf, type Field } from '@feddit-core/core/identity/bot-check/provider';
import { isProviderId, providerIds, providers, type ProviderId } from '@feddit-core/core/identity/bot-check/providers';
import { Badge } from '@feddit-core/ui/components/badge';
import { Breadcrumbs } from '@feddit-core/ui/components/breadcrumbs';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { Input } from '@feddit-core/ui/components/input';
import { Link } from '@feddit-core/ui/components/link';
import { Notice } from '@feddit-core/ui/components/notice';
import { RadioGroup } from '@feddit-core/ui/components/radio-group';
import { Switch } from '@feddit-core/ui/components/switch';
import { Text } from '@feddit-core/ui/components/text';
import { TextField } from '@feddit-core/ui/components/text-field';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { type } from 'arktype';
import { Fragment, useState } from 'react';
import type { MessageKey } from '../../../../i18n/translate.ts';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { forbidden, formSession, principalOf, readForm, sameOrigin } from '../../../../server/auth.ts';
import { useRouteHydrated } from '../../../../shell/hydration.ts';
import { PageSection } from '../../../../shell/page-section.tsx';
import { adminPaths } from '../../../../shell/paths.ts';
import { SearchText } from '../../../auth/-route.ts';
import { areaPage } from '../../../../shell/area-page.ts';
import { adminPending } from '../../-pending.tsx';
import { AdminRow, AdminRows } from '../../-rows.tsx';
import { adminHead } from '../../settings/-head.ts';
import { AccessNotice } from '../../settings/-ui.tsx';
import { BotCheckBadge, botCheckState, providerName, type BotCheckState } from '../-bot-check.tsx';
import { signInData } from '../-load.ts';

// The sign-up bot check's page under the Sign-in tab (core identity/bot-check/config.ts): the provider
// as a radio list, then the chosen provider's fields (secrets write-only: once saved only "Saved" and
// Replace), the switch, and Remove keys per provider, in plain forms: 303 to ?saved=1, or back with
// ?error=settings.invalid&fields=<the refused fields> and what was typed except secrets, which never
// ride in an address. Choosing another provider while the last one has keys asks whether to keep them,
// so switching back needs no new keys. Without scripts a new provider's fields appear once it is saved.
// While the server variables set the check the page is read only.

const path = `${adminPaths.signIn}/bot-check`;
const Search = type({
  'saved?': SearchText,
  'removed?': SearchText,
  'error?': SearchText,
  'fields?': SearchText,
  'provider?': SearchText,
  'enabled?': "'on' | 'off'",
  /** What was typed in the fields that are not secret, as a query string. */
  'typed?': SearchText,
  /** The secret field to type anew. */
  'replace?': SearchText,
});
/** A field's form name, per provider, so a switch made before scripts run never posts one provider's values as another's. */
const fieldName = (id: ProviderId, name: string) => `field.${id}.${name}`;
const removeForm = (id: ProviderId) => `bot-check-remove-${id}`;

const loadBotCheck = createServerFn({ method: 'GET' }).handler(() => signInData(path));

export const Route = createFileRoute('/admin/sign-in/bot-check/')({
  validateSearch: Search,
  loader: () => loadBotCheck(),
  head: adminHead('botCheck.title'),
  staticData: areaPage({ title: (t) => t('admin', 'botCheck.title') }),
  pendingComponent: adminPending('form'),
  component: BotCheckPage,
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!sameOrigin(request)) return forbidden();
        const { session, reply } = await formSession(request);
        if (!session) return reply({ redirect: `/auth/sign-in?redirect=${encodeURIComponent(path)}` });
        const form = await readForm(request);
        const principal = principalOf(session.view);
        const provider = form.provider ?? '';
        if (form.intent === 'remove' && isProviderId(provider)) {
          const removed = await changeBotCheckAs(principal, { kind: 'remove', provider });
          return reply({ redirect: `${path}?${new URLSearchParams(removed.ok ? { removed: provider } : { error: removed.reason })}` });
        }
        if (form.intent !== 'save' || (provider !== 'none' && !isProviderId(provider)))
          return reply({ redirect: `${path}?error=settings.invalid` });
        const chosen = provider === 'none' ? null : provider;
        // Only the chosen provider's fields: another's, posted by a switch made before scripts ran, are not its values.
        const prefix = chosen ? fieldName(chosen, '') : null;
        const values = prefix
          ? Object.fromEntries(
              Object.entries(form)
                .filter(([name]) => name.startsWith(prefix))
                .map(([name, value]) => [name.slice(prefix.length), value]),
            )
          : {};
        const enabled = form.enabled === 'on';
        const previous = form.previous === 'remove' ? 'remove' : 'keep';
        const saved = await changeBotCheckAs(principal, { kind: 'save', provider: chosen, enabled, values, previous });
        if (saved.ok) return reply({ redirect: `${path}?saved=1` });
        const back = new URLSearchParams({ error: saved.reason });
        if (saved.fields.length > 0 && chosen) {
          const plain = providers[chosen].fields.filter((field) => field.kind !== 'secret').map((field) => field.name);
          back.set('fields', saved.fields.join(' '));
          back.set('provider', chosen);
          back.set('enabled', enabled ? 'on' : 'off');
          back.set('typed', new URLSearchParams(Object.entries(values).filter(([name]) => plain.includes(name))).toString());
        }
        return reply({ redirect: `${path}?${back}` });
      },
    },
  },
});

/** Each field's label, by its name in the provider modules. */
const fieldLabels: Record<string, MessageKey<'admin'>> = {
  siteKey: 'botCheck.field.siteKey',
  secret: 'botCheck.field.secret',
  route: 'botCheck.field.route',
  version: 'botCheck.field.version',
  threshold: 'botCheck.field.threshold',
  projectId: 'botCheck.field.projectId',
  apiKey: 'botCheck.field.apiKey',
};
/** Each choice's label, as `<field>.<choice>`. */
const choiceLabels: Record<string, MessageKey<'admin'>> = {
  'route.siteverify': 'botCheck.route.siteverify',
  'route.assessment': 'botCheck.route.assessment',
  'version.v3': 'botCheck.version.v3',
  'version.v2': 'botCheck.version.v2',
};
const where: Record<ProviderId, MessageKey<'admin'>> = {
  turnstile: 'botCheck.where.turnstile',
  hcaptcha: 'botCheck.where.hcaptcha',
  recaptcha: 'botCheck.where.recaptcha',
};
const keysLink: Record<ProviderId, MessageKey<'admin'>> = {
  turnstile: 'botCheck.keys.turnstile',
  hcaptcha: 'botCheck.keys.hcaptcha',
  recaptcha: 'botCheck.keys.recaptcha',
};

function useLabels() {
  const { t } = useTranslate();
  const label = (key: MessageKey<'admin'> | undefined, fallback: string) => (key ? t('admin', key) : fallback);
  return {
    field: (name: string) => label(fieldLabels[name], name),
    choice: (name: string, choice: string) => label(choiceLabels[`${name}.${choice}`], choice),
  };
}

function BotCheckPage() {
  const { t } = useTranslate();
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  useRouteHydrated();
  if (data.access !== 'ok') return <AccessNotice access={data.access} />;
  const view = data.botCheck;
  const state = botCheckState(view);
  const name = providerName(view);
  const removed = search.removed && isProviderId(search.removed) ? providers[search.removed].name : null;
  return (
    <div className="adm-page pb-sections">
      <Breadcrumbs
        aria-label={t('admin', 'botCheck.trail')}
        items={[{ label: t('admin', 'signin.title'), href: adminPaths.signIn }, { label: t('admin', 'botCheck.title') }]}
      />
      {search.saved && (
        <Notice role="status" tone="success">
          {t('admin', 'botCheck.saved')}
        </Notice>
      )}
      {removed && (
        <Notice role="status" tone="success">
          {t('admin', 'botCheck.removed', { provider: removed })}
        </Notice>
      )}
      {search.error && (
        <Notice role="alert" tone="danger">
          {t('admin', 'botCheck.failed')}
        </Notice>
      )}
      {state === 'server' && (
        <Notice tone="neutral" title={t('admin', 'botCheck.server.title')}>
          {t('admin', 'botCheck.server', { names: view.serverVariables.join(', ') })}
        </Notice>
      )}
      {/* Broken by the server variables, or by the saved keys: each says what to fix. */}
      {view.incomplete.length > 0 ? (
        <Notice tone="danger" title={t('admin', 'botCheck.incomplete.title')}>
          {t('admin', 'botCheck.incomplete', { names: view.incomplete.join(', ') })}
        </Notice>
      ) : (
        state === 'broken' && <Notice tone="danger">{t('admin', 'botCheck.broken')}</Notice>
      )}
      <div className="adm-line">
        <BotCheckBadge state={state} />
        <Text size="sm">{name ? t('admin', 'botCheck.summary', { provider: name }) : t('admin', 'botCheck.summary.none')}</Text>
      </div>
      {state === 'server' ? <ServerManaged view={view} /> : <BotCheckForm view={view} state={state} />}
    </div>
  );
}

type Choice = ProviderId | 'none';

/** The form: what is saved, or what was typed when a save was refused. */
function BotCheckForm({ view, state }: { view: BotCheckAdminView; state: BotCheckState }) {
  const { t } = useTranslate();
  const search = Route.useSearch();
  const refused = new Set(search.fields?.split(' '));
  // After a refused save, or Replace on a provider's secret, the page opens on that provider.
  const named = search.provider && isProviderId(search.provider) ? search.provider : null;
  const typing = refused.size > 0 && named !== null;
  const [chosen, setChosen] = useState<Choice>(() => ((typing || search.replace) && named ? named : (view.provider ?? 'none')));
  const savedOf = (id: ProviderId) => view.saved.find((saved) => saved.id === id);
  const current = chosen === 'none' ? undefined : savedOf(chosen);
  // The provider chosen before, whose keys the admin keeps or removes when choosing another one.
  const before = view.provider && view.provider !== chosen && savedOf(view.provider) ? view.provider : null;
  const others = view.saved.filter((saved) => saved.id !== chosen);
  const enabledAtFirst = typing ? search.enabled === 'on' : chosen === view.provider ? view.enabled : true;
  return (
    <>
      <PageSection>
        <form className="pb-fields" method="post" action={path} noValidate aria-label={t('admin', 'botCheck.formLabel')}>
          <Input.Input type="hidden" name="intent" value="save" />
          <RadioGroup<Choice>
            label={t('admin', 'botCheck.provider')}
            name="provider"
            value={chosen}
            onChange={setChosen}
            options={[
              { value: 'none', label: t('admin', 'botCheck.provider.none') },
              ...providerIds.map((id) => ({ value: id, label: providers[id].name })),
            ]}
          />
          {chosen === 'none' ? (
            <Text as="p" size="sm" color="muted">
              {t('admin', 'botCheck.none')}
            </Text>
          ) : (
            <>
              <Text as="p" size="sm" color="muted">
                {t('admin', where[chosen], { host: view.host })}{' '}
                <Link href={providers[chosen].keysUrl}>{t('admin', keysLink[chosen])}</Link>
              </Text>
              {before && (
                <RadioGroup
                  label={t('admin', 'botCheck.previous', { provider: providers[before].name })}
                  name="previous"
                  defaultValue="keep"
                  options={[
                    { value: 'keep', label: t('admin', 'botCheck.previous.keep') },
                    { value: 'remove', label: t('admin', 'botCheck.previous.remove') },
                  ]}
                />
              )}
              <ProviderFields
                key={chosen}
                id={chosen}
                initial={
                  typing && search.provider === chosen
                    ? Object.fromEntries(new URLSearchParams(search.typed ?? ''))
                    : (current?.values ?? {})
                }
                secrets={current?.secrets ?? []}
                refused={refused}
                replace={search.replace ?? null}
                broken={state === 'broken' && view.incomplete.length === 0}
              />
              <Switch
                key={`enabled-${chosen}`}
                label={t('admin', 'botCheck.enabled')}
                description={t('admin', 'botCheck.enabled.hint')}
                name="enabled"
                value="on"
                defaultSelected={enabledAtFirst}
              />
            </>
          )}
          <div className="adm-actions">
            <Text color="muted" size="sm">
              {t('admin', 'settings.save.hint')}
            </Text>
            {current && (
              <Button type="submit" form={removeForm(current.id)} variant="danger-ghost">
                {t('admin', 'botCheck.remove')}
              </Button>
            )}
            <Button type="submit" variant="primary">
              {t('admin', 'botCheck.save')}
            </Button>
          </div>
        </form>
      </PageSection>
      {others.length > 0 && (
        <PageSection title={t('admin', 'botCheck.others')}>
          <AdminRows label={t('admin', 'botCheck.others')}>
            {others.map((saved) => (
              <AdminRow
                key={saved.id}
                title={providers[saved.id].name}
                end={
                  <Button type="submit" form={removeForm(saved.id)} size="sm" variant="danger-ghost">
                    {t('admin', 'botCheck.remove')}
                  </Button>
                }
              />
            ))}
          </AdminRows>
        </PageSection>
      )}
      {view.saved.map((saved) => (
        <form key={saved.id} id={removeForm(saved.id)} method="post" action={path} hidden>
          <Input.Input type="hidden" name="intent" value="remove" />
          <Input.Input type="hidden" name="provider" value={saved.id} />
        </form>
      ))}
    </>
  );
}

/** The chosen provider's fields, as its choices show them (reCAPTCHA's route and version decide the rest). */
function ProviderFields({
  id,
  initial,
  secrets,
  refused,
  replace,
  broken,
}: {
  id: ProviderId;
  initial: Record<string, string>;
  secrets: string[];
  refused: Set<string>;
  replace: string | null;
  broken: boolean;
}) {
  const { t } = useTranslate();
  const labels = useLabels();
  const provider = providers[id];
  const [choices, setChoices] = useState<Record<string, string>>(initial);
  const shown = new Set(provider.shown(choices));
  const invalid = (field: Field) =>
    refused.has(field.name)
      ? { invalid: true, errorMessage: t('admin', field.kind === 'number' ? 'botCheck.invalid.threshold' : 'botCheck.invalid') }
      : {};
  return provider.fields
    .filter((field) => shown.has(field.name))
    .map((field) => {
      const label = labels.field(field.name);
      const name = fieldName(id, field.name);
      if (field.kind === 'choice')
        return (
          <Fragment key={field.name}>
            <RadioGroup
              label={label}
              name={name}
              value={valueOf(provider, choices, field.name)}
              onChange={(value: string) => setChoices((before) => ({ ...before, [field.name]: value }))}
              options={(field.choices ?? []).map((choice) => ({ value: choice, label: labels.choice(field.name, choice) }))}
            />
            {field.name === 'route' && valueOf(provider, choices, 'route') === 'siteverify' && (
              <Notice tone="warning">{t('admin', 'botCheck.route.warning')}</Notice>
            )}
          </Fragment>
        );
      // A saved secret shows as Saved with Replace, unless the admin asked to replace it, a save just refused it, or the keys no longer work.
      if (field.kind === 'secret' && secrets.includes(field.name) && replace !== field.name && !refused.has(field.name) && !broken)
        return (
          <div key={field.name} className="adm-secret">
            <Text as="p" variant="label" size="md">
              {label}
            </Text>
            <div className="adm-line">
              <Badge tone="success">{t('admin', 'botCheck.secret.saved')}</Badge>
              <Text size="sm" color="muted">
                {t('admin', 'botCheck.secret.never')}
              </Text>
              <ButtonLink href={`${path}?${new URLSearchParams({ replace: field.name, provider: id })}`} size="sm" variant="neutral">
                {t('admin', 'botCheck.secret.replace')}
              </ButtonLink>
            </div>
          </div>
        );
      if (field.kind === 'secret')
        return (
          <TextField
            key={field.name}
            label={label}
            name={name}
            type="password"
            autoComplete="new-password"
            maxLength={200}
            {...(secrets.includes(field.name) && { description: t('admin', 'botCheck.secret.replaces') })}
            {...invalid(field)}
          />
        );
      return (
        <TextField
          key={field.name}
          label={label}
          name={name}
          defaultValue={initial[field.name] || (field.kind === 'number' ? (field.initial ?? '') : '')}
          autoComplete="off"
          spellCheck={false}
          maxLength={field.kind === 'number' ? 5 : 100}
          {...(field.kind === 'number' && { inputMode: 'decimal' as const, className: 'adm-number' })}
          {...(field.name === 'siteKey' && { description: t('admin', 'botCheck.field.siteKey.hint') })}
          {...(field.kind === 'number' && { description: t('admin', 'botCheck.field.threshold.hint') })}
          {...invalid(field)}
        />
      );
    });
}

/** The server's configuration, read only: its values that are not secret, never a secret. */
function ServerManaged({ view }: { view: BotCheckAdminView }) {
  const { t } = useTranslate();
  const labels = useLabels();
  const saved = view.saved[0];
  if (!view.provider || !saved) return null;
  const provider = providers[view.provider];
  const shown = new Set(provider.shown(saved.values));
  return (
    <PageSection>
      <RadioGroup
        label={t('admin', 'botCheck.provider')}
        value={view.provider}
        disabled
        options={[
          { value: 'none', label: t('admin', 'botCheck.provider.none') },
          ...providerIds.map((id) => ({ value: id, label: providers[id].name })),
        ]}
      />
      {provider.fields
        .filter((field) => shown.has(field.name))
        .map((field) =>
          field.kind === 'secret' ? (
            <div key={field.name} className="adm-secret">
              <Text as="p" variant="label" size="md">
                {labels.field(field.name)}
              </Text>
              <div className="adm-line">
                <Badge tone="neutral">{t('admin', 'signin.state.server')}</Badge>
              </div>
            </div>
          ) : (
            <TextField
              key={field.name}
              label={labels.field(field.name)}
              value={
                field.kind === 'choice'
                  ? labels.choice(field.name, valueOf(provider, saved.values, field.name))
                  : valueOf(provider, saved.values, field.name)
              }
              readOnly
            />
          ),
        )}
      <Switch label={t('admin', 'botCheck.enabled')} description={t('admin', 'botCheck.enabled.hint')} defaultSelected disabled />
    </PageSection>
  );
}
