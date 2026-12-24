import { settingsOverview } from '@feddit-core/core/settings/overview';
import { invalidSetting, updateSettingsAs, type SettingsPatch } from '@feddit-core/core/settings/write';
import { killSwitches } from '@feddit-core/schema/site-settings';
import { Badge } from '@feddit-core/ui/components/badge';
import { Button } from '@feddit-core/ui/components/button';
import { Input } from '@feddit-core/ui/components/input';
import { Text } from '@feddit-core/ui/components/text';
import { createFileRoute, defaultStringifySearch, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { setResponseStatus } from '@tanstack/react-start/server';
import { type } from 'arktype';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { forbidden, formSession, pageSession, principalOf, readForm, sameOrigin } from '../../../server/auth.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { PageSection } from '../../../shell/page-section.tsx';
import { SearchText } from '../../auth/-route.ts';
import { accessOf } from './-access.ts';
import { Answer, type FormAnswer } from './-answer.tsx';
import { BannerSection } from './-banner.tsx';
import { bannerPatch, namesProblems, savePatch, switchPatch } from './-form.ts';
import { adminHead } from './-head.ts';
import { areaPage } from '../../../shell/area-page.ts';
import { adminPending } from '../-pending.tsx';
import { SaveForm } from './-save-form.tsx';
import { SiteImageForms, SiteImagesSection } from './-site-images.tsx';
import settingsCss from './-settings.css?url';
import { AccessNotice } from './-ui.tsx';

// /admin/settings (R2 pick admin-tabs, its Site tab): identity, the operator's details that fill
// the legal pages, the registration cap, whether members create communities, the post limit and the
// federation settings in one form (-save-form.tsx), then the site banner in its own form (-banner.tsx), then one
// kill switch per row with its own POST (an emergency needs no form edit). The logo and favicon sit in the Save form after
// Identity and post by themselves (-site-images.tsx, images/$slot.ts). The switches sit below the
// form because a form cannot hold another. Plain forms: 303 to
// ?saved=<intent>, or back with ?error=<reason>, `form` naming the form where it is not Save's and `field` the
// field to mark, where the page opens. For the disallowed names ?names= brings back what was typed, so the page
// can name its wrong lines with scripts off.

const Search = type({ 'saved?': SearchText, 'error?': SearchText, 'form?': SearchText, 'field?': SearchText, 'names?': SearchText });
const path = '/admin/settings';
const namesKey = 'registration.disallowed_names';
/** The most of the typed names an address carries, encoded: a longer list comes back as it was saved, with a message for the field. */
const NAMES_IN_ADDRESS = 4000;
const Intent = type({ intent: "'save' | 'switch' | 'banner'" });

/** Where each form's answer lands: beside its button. Save's is in view wherever the page opens. */
const anchors = { save: '', switch: '#switches', banner: '#banner-answer' } as const;
/** The fields the page opens at, by focus (`autoFocus`): the ones typed in. A browser takes no such focus in a page opened at an anchor. */
const opensAt = (intent: keyof typeof anchors, field: string | null) =>
  field !== null && (intent === 'save' || /\.(title|message|label|href)$/.test(field));

const loadSettings = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await pageSession();
  if (!session) throw redirect({ to: '/auth/sign-in', search: { redirect: path } });
  const access = accessOf(session);
  // Signed in but not an admin with two-factor on: the denial copy, answered as a 403 (as the report queue does).
  if (access !== 'ok') {
    setResponseStatus(403);
    return { access } as const;
  }
  const overview = await settingsOverview(principalOf(session.view));
  // Core checks admin standing again; a refusal here (two-factor turned off since) is the same denial.
  if (!overview.ok) {
    setResponseStatus(403);
    return { access: 'not-admin' } as const;
  }
  const { values, unreadable, images, accounts, host } = overview;
  return { access, values, unreadable, images, accounts, host } as const;
});

export const Route = createFileRoute('/admin/settings/')({
  validateSearch: Search,
  loader: () => loadSettings(),
  head: (context) => ({ ...adminHead('settings.title')(context), links: [{ rel: 'stylesheet', href: settingsCss }] }),
  staticData: areaPage({ title: (t) => t('admin', 'settings.title') }),
  pendingComponent: adminPending('form'),
  component: Settings,
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!sameOrigin(request)) return forbidden();
        const { session, reply } = await formSession(request);
        if (!session) return reply({ redirect: `/auth/sign-in?redirect=${encodeURIComponent(path)}` });
        const form = await readForm(request);
        const intent = Intent(form);
        if (intent instanceof type.errors) return reply({ redirect: `${path}?error=settings.invalid` });
        const refused = (field: string | null, reason = 'settings.invalid') =>
          reply({
            redirect: `${path}?${new URLSearchParams({
              error: reason,
              ...(field && { field }),
              ...(intent.intent !== 'save' && { form: intent.intent }),
            })}${opensAt(intent.intent, field) ? '' : anchors[intent.intent]}`,
          });
        // The banner's own checks name a field; only an admin learns them, as updateSettingsAs
        // decides for the others. An empty patch asks the policy alone, with its exact reason.
        if (accessOf(session) !== 'ok') {
          const denied = await updateSettingsAs(principalOf(session.view), {});
          if (!denied.ok) return reply({ redirect: `${path}?${new URLSearchParams({ error: denied.reason })}` });
        }
        let patch: SettingsPatch | null;
        if (intent.intent === 'banner') {
          const checked = bannerPatch(form);
          if ('field' in checked) return refused(checked.field);
          patch = checked.patch;
        } else patch = intent.intent === 'save' ? savePatch(form) : switchPatch(form);
        if (!patch) return refused(null);
        const result = await updateSettingsAs(principalOf(session.view), patch);
        if (result.ok) return reply({ redirect: `${path}?saved=${intent.intent}${anchors[intent.intent]}` });
        const field = result.reason === 'settings.invalid' ? invalidSetting(patch) : null;
        const names = form[namesKey]?.replaceAll('\r\n', '\n');
        if (field === namesKey && names && encodeURIComponent(names).length <= NAMES_IN_ADDRESS)
          // The router's own writer: a list that reads as JSON, such as 123, comes back as the text it is.
          return reply({ redirect: path + defaultStringifySearch({ error: result.reason, field, names }) });
        return refused(field, result.reason);
      },
    },
  },
});

function Settings() {
  const { t } = useTranslate();
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  useRouteHydrated();
  if (data.access !== 'ok') return <AccessNotice access={data.access} />;
  const { values, images, accounts, host, unreadable } = data;
  const invalid = search.error === 'settings.invalid' ? search.field : undefined;
  const form = search.form ?? 'save';
  /** What the server said to a form's last post. */
  const answerOf = (which: keyof typeof anchors): FormAnswer =>
    search.saved === which ? 'saved' : search.error && form === which ? 'failed' : null;
  return (
    <div className="pb-sections">
      <SiteImageForms />
      <SaveForm
        values={values}
        accounts={accounts}
        host={host}
        answered={answerOf('save')}
        refused={form === 'save' ? invalid : undefined}
        // Only a list with something wrong in it: a link to this page cannot put one in the box that Save would take.
        typedNames={invalid === namesKey && search.names && namesProblems(search.names).length > 0 ? search.names : undefined}
        siteImages={
          <SiteImagesSection images={images} saved={search.saved} refused={search.error && { slot: form, reason: search.error }} />
        }
      />
      <BannerSection
        banner={values['site.banner']}
        answer={answerOf('banner')}
        invalid={form === 'banner' ? invalid : undefined}
        unreadable={unreadable.includes('site.banner')}
      />
      <PageSection id="switches" title={t('admin', 'settings.switches')} hint={t('admin', 'settings.switches.hint')}>
        {answerOf('switch') && <Answer answer={answerOf('switch')} saved={t('admin', 'settings.saved')} />}
        <ul className="adm-switches pb-section__rows">
          {killSwitches.map((key) => (
            <KillSwitch key={key} name={key} on={values[key]} />
          ))}
        </ul>
      </PageSection>
    </div>
  );
}

/**
 * One kill switch: its name and state, what it does now, what pausing does, and one button that
 * posts the opposite state. A plain form, so it works before hydration and with scripts off.
 */
function KillSwitch({ name, on }: { name: (typeof killSwitches)[number]; on: boolean }) {
  const { t } = useTranslate();
  const help = `switch-${name.replace('.', '-')}-help`;
  return (
    <li className="adm-switch" data-switch={name}>
      <div className="adm-switch__text">
        <span className="adm-switch__name">
          <Text variant="label" size="md">
            {t('admin', `settings.switch.${name}.label`)}
          </Text>
          {on ? (
            <Badge tone="success">{t('admin', 'settings.state.on')}</Badge>
          ) : (
            <Text role="status">
              <Badge tone="warning">{t('admin', 'settings.state.off')}</Badge>
            </Text>
          )}
        </span>
        <Text>{t('admin', on ? `settings.switch.${name}.on` : `settings.switch.${name}.off`)}</Text>
        <Text color="muted" size="sm" id={help}>
          {t('admin', `settings.switch.${name}.help`)}
        </Text>
      </div>
      <form method="post" action={path}>
        <Input.Input type="hidden" name="intent" value="switch" />
        <Input.Input type="hidden" name="key" value={name} />
        <Input.Input type="hidden" name="state" value={on ? 'off' : 'on'} />
        <Button type="submit" variant={on ? 'neutral' : 'primary'} size="sm" aria-describedby={help}>
          {t('admin', on ? `settings.switch.${name}.pause` : `settings.switch.${name}.resume`)}
        </Button>
      </form>
    </li>
  );
}
