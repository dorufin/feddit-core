import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { LeadIn } from '@feddit-core/ui/components/lead-in';
import { TabColumn } from '@feddit-core/ui/components/tab-column';
import type { Scheme } from '@feddit-core/ui/theme/root';
import { useId, useState, type ReactNode } from 'react';
import authCss from '../auth/-ui/auth.css?url';
import { AuthForm, Field } from '../auth/-ui/form.tsx';
import { GoogleButton } from '../auth/-ui/google-button.tsx';
import { FormActions } from '../auth/-ui/page.tsx';
import settingsCss from '../settings/-ui/settings.css?url';
import { AppearanceChoice } from '../settings/account/-appearance.tsx';
import detailsCss from '../c/-ui/details.css?url';
import submitCss from '../submit/-ui/submit.css?url';
import { CommunityRules } from '../submit/-ui/community-rules.tsx';
import type { CommunityPanel } from '../submit/-types.ts';
import type { Composition } from './-states.tsx';

// The account pages' compositions (sign in and the other auth pages, settings, Create post), with a state
// page each at /kit/<key>, registered in -states.tsx. Their styles are the routes' own, linked here as the
// routes link them; each sample sits in its page's class, as on its page.

function Styled({ page, children }: { page: 'auth-page' | 'settings' | 'cmp-page'; children: ReactNode }) {
  return (
    <div className={page}>
      <link rel="stylesheet" href={authCss} precedence="default" />
      <link rel="stylesheet" href={settingsCss} precedence="default" />
      <link rel="stylesheet" href={detailsCss} precedence="default" />
      <link rel="stylesheet" href={submitCss} precedence="default" />
      {children}
    </div>
  );
}

/** A form field, alone or refused by the server (the form's alert links to it and it says so too). */
function SampleField({ disabled, refused }: { disabled?: boolean; refused?: boolean }) {
  const field = (
    <Field label="Username" name="username" autoComplete="username" placeholder="sam" hint="Letters, digits and _." disabled={disabled} />
  );
  return (
    <Styled page="auth-page">
      <AuthForm
        action="/kit/auth-field"
        label={refused ? 'Refused sample form' : 'Sample form'}
        error={refused ? 'name.taken' : undefined}
        className="auth-form"
      >
        {field}
      </AuthForm>
    </Styled>
  );
}

/** The end of a form: the submit, then another way on under it as a lead-in and its button. */
function Actions({ disabled, pending }: { disabled?: boolean; pending?: boolean }) {
  return (
    <Styled page="auth-page">
      <FormActions
        lead={
          <LeadIn text="No account?">
            <ButtonLink href="/auth/sign-up" variant="neutral">
              Sign up with an invite
            </ButtonLink>
          </LeadIn>
        }
      >
        <Button variant="primary" disabled={disabled} pending={pending}>
          Continue
        </Button>
      </FormActions>
    </Styled>
  );
}

/** Continue with Google at the top of sign in and sign up, in Google's own colours (auth.css). */
function Google({ disabled }: { disabled?: boolean }) {
  return (
    <Styled page="auth-page">
      <GoogleButton label="Continue with Google" disabled={disabled} />
    </Styled>
  );
}

function Tabs({ current }: { current?: string }) {
  return (
    <Styled page="settings">
      {/* The tabs as the settings pages have them (TabColumn), the column alone: a phone's Settings list. */}
      <TabColumn
        aria-label={current ? `Settings, ${current} current` : 'Settings, none current'}
        items={['Account', 'Security', 'Blocks'].map((label) => ({ to: `/kit/settings-tabs#${label}`, label, active: label === current }))}
        list
      />
    </Styled>
  );
}

/** Appearance on the Account tab, with its own state so the gallery's scheme stays as it is. */
function Appearance({ initial = 'system', disabled }: { initial?: Scheme; disabled?: boolean }) {
  const [scheme, setScheme] = useState<Scheme>(initial);
  return (
    <Styled page="settings">
      <AppearanceChoice id={`appearance${useId()}`} value={scheme} onChange={setScheme} disabled={disabled} />
    </Styled>
  );
}

const panel: CommunityPanel = {
  id: 'sample',
  handle: 'bushwalking',
  title: 'Bushwalking',
  initial: 'B',
  picture: null,
  about: 'Tracks, huts and weather in the ranges.',
  stats: [{ key: 'subscribers', label: 'Subscribers', value: '1,204' }],
  warning: 'Name the track, not your camp.',
  sensitive: false,
  closed: null,
  rules: [
    { title: 'Be civil', html: '<p>Argue the point, not the person.</p>' },
    { title: 'Stay on topic', html: null },
  ],
};

function Rules({ loading }: { loading?: boolean }) {
  return (
    <Styled page="cmp-page">
      <aside className="pb-panels cm-rail" aria-label={`Community rules, ${loading ? 'loading' : 'chosen'}`} aria-busy={loading}>
        <CommunityRules panel={loading ? null : panel} without="loading" />
      </aside>
    </Styled>
  );
}

export const accountPieces: Readonly<Record<string, Composition>> = {
  'auth-field': {
    name: 'Account form field',
    states: { rest: () => <SampleField />, disabled: () => <SampleField disabled />, invalid: () => <SampleField refused /> },
  },
  'form-actions': {
    name: 'Account form actions',
    states: { rest: () => <Actions />, disabled: () => <Actions disabled />, pending: () => <Actions pending /> },
  },
  'google-button': {
    name: 'Continue with Google',
    states: { rest: () => <Google />, disabled: () => <Google disabled /> },
  },
  'settings-tabs': {
    name: 'Settings tabs',
    states: { rest: () => <Tabs />, selected: () => <Tabs current="Security" /> },
  },
  'settings-appearance': {
    name: 'Appearance on the Account tab',
    states: { rest: () => <Appearance />, selected: () => <Appearance initial="dark" />, disabled: () => <Appearance disabled /> },
  },
  'community-rules': {
    name: 'Community rules on Create post',
    // Nothing in it to press: no `rest`, which the state specs would hover and focus.
    states: { selected: () => <Rules />, pending: () => <Rules loading /> },
  },
};
