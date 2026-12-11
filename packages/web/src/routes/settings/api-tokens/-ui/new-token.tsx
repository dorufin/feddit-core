import { isStaffScope, tokenLimit, tokenNameMax, type ApiScope } from '@feddit-core/schema/api/scopes';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { CheckboxGroup } from '@feddit-core/ui/components/checkbox-group';
import { Link } from '@feddit-core/ui/components/link';
import { Checkbox as MuxCheckbox } from '@feddit-core/ui/components/mux-checkbox';
import { LinkedDisclosure } from '@feddit-core/ui/components/linked-disclosure';
import { Notice } from '@feddit-core/ui/components/notice';
import { RadioField } from '@feddit-core/ui/components/radio-field';
import { RadioGroup } from '@feddit-core/ui/components/radio-group';
import { Select } from '@feddit-core/ui/components/select';
import { Text } from '@feddit-core/ui/components/text';
import { TextField } from '@feddit-core/ui/components/text-field';
import { getRouteApi } from '@tanstack/react-router';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { SettingsLayout, SettingsSection } from '../../account/-nav.tsx';
import type { NewTokenData } from '../-load.ts';
import {
  asTokenError,
  expiryDays,
  newTokenPath,
  presetIds,
  presets,
  scopeGroups,
  tokensPath,
  type Preset,
  type TokenError,
} from '../-shared.ts';
import { sendTokenForm } from './send.ts';

const root = getRouteApi('__root__');

/**
 * New token: a name, a preset (Read only, and Moderation bot and Admin tool for those who can use them), "Choose
 * exactly" behind a disclosure for the full grouped list, and the expiry. The form only mirrors core's rules.
 */
export function NewTokenPage({ data, search }: { data: NewTokenData; search: { error?: string; exact?: number | string } }) {
  const { t } = useTranslate();
  return (
    <SettingsLayout admin={data.admin} title={t('tokens', 'new.title')}>
      <SettingsSection id="new-token" title={t('tokens', 'new')}>
        <Text as="p" size="sm" color="muted">
          {t('tokens', 'form.lead')}
        </Text>
        {!data.api ? (
          <Notice>{t('tokens', 'off')}</Notice>
        ) : data.full ? (
          <Notice tone="warning">{t('tokens', 'full', { limit: tokenLimit })}</Notice>
        ) : (
          <TokenForm data={data} initialError={asTokenError(search.error)} exactAtFirst={search.exact !== undefined} />
        )}
      </SettingsSection>
    </SettingsLayout>
  );
}

/** Why admin scopes cannot be chosen in this session, with what to do; nothing when they can. */
function AdminLock({ data }: { data: NewTokenData }) {
  const { t } = useTranslate();
  if (data.adminScopes === 'session') return <Notice tone="warning">{t('tokens', 'lock.session')}</Notice>;
  if (data.adminScopes === 'two-factor-off')
    return (
      <Notice tone="warning">
        {t('tokens', 'lock.off')} <Link href="/settings/security#two-factor">{t('tokens', 'lock.offLink')}</Link>
      </Notice>
    );
  return null;
}

function TokenForm({
  data,
  initialError,
  exactAtFirst,
}: {
  data: NewTokenData;
  initialError: TokenError | undefined;
  exactAtFirst: boolean;
}) {
  const { t } = useTranslate();
  const { shell } = root.useLoaderData();
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  // Set from the press until the answer is in, so a second press, or Enter in the name, posts nothing meanwhile.
  const sending = useRef(false);
  const [preset, setPreset] = useState<Preset>('read');
  // Open, the boxes decide and the form says so (exact=1); closed, the preset does, whatever the boxes hold.
  const [exact, setExact] = useState(exactAtFirst);
  const [ticked, setTicked] = useState<readonly ApiScope[]>(presets.read);
  const [expires, setExpires] = useState<string>('90');

  const canModerate = data.admin || shell.moderating > 0;
  const adminOpen = data.adminScopes === 'yes';
  const offered = presetIds.filter((id) => id === 'read' || (id === 'mod' && canModerate) || (id === 'admin' && data.adminScopes !== null));
  const groups = scopeGroups.filter((group) => !('who' in group) || (group.who === 'mod' ? canModerate : data.adminScopes !== null));
  // A moderation or admin scope caps the expiry at 90 days (tokenDays.staffMax).
  const staff = (exact ? ticked : presets[preset]).some(isStaffScope);
  const expiry = staff && expires === '365' ? '90' : expires;

  const choose = (id: Preset) => {
    setPreset(id);
    setTicked(presets[id]);
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    const submitter = event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter : null;
    const body = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget, submitter)) if (typeof value === 'string') body.append(name, value);
    setBusy(true);
    const answer = await sendTokenForm(tokensPath, body);
    if ('redirect' in answer) {
      // A full load, as the settings forms do; the list takes the new token from the server, once.
      window.location.assign(answer.redirect);
      return;
    }
    setError(answer.error);
    setBusy(false);
    sending.current = false;
  }

  return (
    <form method="post" action={tokensPath} className="tok-form" aria-label={t('tokens', 'new')} aria-busy={busy} onSubmit={submit}>
      {error && (
        <Notice tone="danger" role="alert">
          {t('tokens', `error.${error}`)}
        </Notice>
      )}
      <TextField
        label={t('tokens', 'form.name')}
        name="name"
        required
        maxLength={tokenNameMax}
        autoComplete="off"
        description={t('tokens', 'form.nameHint')}
      />
      <RadioGroup
        label={t('tokens', 'form.can')}
        name="preset"
        value={preset}
        onChange={(id) => choose(presetIds.find((each) => each === id) ?? 'read')}
      >
        {offered.map((id) => {
          const locked = id === 'admin' && !adminOpen;
          return (
            <RadioField.Root key={id} value={id} disabled={locked}>
              <RadioField.Button>
                <RadioField.Indicator>
                  <RadioField.Dot />
                </RadioField.Indicator>
                {t('tokens', `preset.${id}`)}
              </RadioField.Button>
              <RadioField.Description>
                {t('tokens', `preset.${id}.line`)}{' '}
                {locked ? (
                  <Text size="sm" color="muted" className="tok-scope-names">
                    {t('tokens', 'preset.admin.locked')}
                  </Text>
                ) : (
                  <Text variant="mono" size="sm" color="muted" className="tok-scope-names">
                    {presets[id].join(' ')}
                  </Text>
                )}
              </RadioField.Description>
            </RadioField.Root>
          );
        })}
      </RadioGroup>
      <AdminLock data={data} />
      <LinkedDisclosure
        id="exact"
        title={t('tokens', 'exact')}
        openHref={`${newTokenPath}?exact=1#exact`}
        defaultExpanded={exactAtFirst}
        onExpandedChange={setExact}
      >
        <div className="tok-groups">
          {exact && <input type="hidden" name="exact" value="1" />}
          <Text as="p" size="sm" color="muted">
            {t('tokens', 'exact.lead')}
          </Text>
          {groups.map((group) => {
            const own: readonly ApiScope[] = group.scopes;
            return (
              <div key={group.id} className="tok-group">
                <CheckboxGroup
                  label={t('tokens', `group.${group.id}`)}
                  name="scopes"
                  value={ticked.filter((scope) => own.includes(scope))}
                  onChange={(values) =>
                    setTicked([...ticked.filter((scope) => !own.includes(scope)), ...own.filter((scope) => values.includes(scope))])
                  }
                  disabled={group.id === 'admin' && !adminOpen}
                >
                  {group.scopes.map((scope) => (
                    <MuxCheckbox key={scope} value={scope}>
                      {t('tokens', `scope.${scope}`)}
                      <Text variant="mono" size="sm" color="muted" className="tok-scope-names">
                        {scope}
                      </Text>
                    </MuxCheckbox>
                  ))}
                </CheckboxGroup>
              </div>
            );
          })}
        </div>
      </LinkedDisclosure>
      <Select
        label={t('tokens', 'expires')}
        name="expires"
        value={expiry}
        onChange={setExpires}
        description={t('tokens', 'expires.hint')}
        items={expiryDays.map((days) => ({ id: days, label: t('tokens', `expires.${days}`), disabled: days === '365' && staff }))}
      />
      <div className="settings__actions">
        <Button type="submit" variant="primary" name="intent" value="create" pending={busy}>
          {t('tokens', 'create')}
        </Button>
        <ButtonLink href={tokensPath} variant="neutral">
          {t('tokens', 'cancel')}
        </ButtonLink>
      </div>
    </form>
  );
}
