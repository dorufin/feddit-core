import { bannerIcons, bannerTones, type SiteBanner } from '@feddit-core/schema/banner';
import { Button } from '@feddit-core/ui/components/button';
import { ColorField } from '@feddit-core/ui/components/color-field';
import { Notice } from '@feddit-core/ui/components/notice';
import { RadioGroup } from '@feddit-core/ui/components/radio-group';
import { Select } from '@feddit-core/ui/components/select';
import { BannerPreviews } from '@feddit-core/ui/components/site-settings-previews';
import { Switch } from '@feddit-core/ui/components/switch';
import { TextField } from '@feddit-core/ui/components/text-field';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { getRouteApi } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { NoEnterSubmit } from '../-no-enter-submit.tsx';
import { showBannerAgain, useBannerDismissed } from '../../../shell/banner.tsx';
import { PageSection } from '../../../shell/page-section.tsx';
import { Answer, type FormAnswer } from './-answer.tsx';
import { bannerPatch, type BannerField } from './-form.ts';
import { fieldsOf, toField } from './-to-field.ts';
import { AreaField } from './-ui.tsx';

// The Site banner section of /admin/settings (Commons, the mock's Admin view): a plain form of its own
// (intent `banner`) that answers 303 to ?saved=banner beside Publish, or back with
// ?error=settings.invalid&form=banner&field=<name>, at that field. Hydrated, the banner form checks itself before it
// posts, marks the field it refuses and takes the person to it, and posts once.

const root = getRouteApi('__root__');
const path = '/admin/settings';

/** A form that posts once: a second submit while the first is on its way is dropped. */
export function useSendOnce() {
  const [sending, setSending] = useState(false);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (sending) event.preventDefault();
    else setSending(true);
  };
  return { sending, onSubmit };
}

export function BannerSection({
  banner,
  answer,
  invalid,
  unreadable,
}: {
  banner: SiteBanner;
  /** What the server said to the last post. */
  answer: FormAnswer;
  /** The stored banner failed its contract and is shown here, and on every page, as the default (off). */
  unreadable: boolean;
  /** The field the server refused. */
  invalid: string | undefined;
}) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  const { bannerDismissed, shell } = root.useLoaderData();
  const dismissedHere = useBannerDismissed(banner.revision, bannerDismissed);
  const [draft, setDraft] = useState(banner);
  const [problem, setProblem] = useState<string | undefined>(invalid);
  const [said, setSaid] = useState(answer);
  const { sending, onSubmit } = useSendOnce();
  /** A change ends the message, and what the last post was told. */
  const changed = () => {
    setProblem(undefined);
    setSaid(null);
  };
  const set =
    <K extends keyof SiteBanner>(key: K) =>
    (value: SiteBanner[K]) => {
      changed();
      setDraft((current) => ({ ...current, [key]: value }));
    };
  const action = (slot: 'primary' | 'link', part: 'label' | 'href') => (value: string) => {
    changed();
    setDraft((current) => {
      const before = current[slot] ?? { label: '', href: '' };
      const next = { ...before, [part]: value };
      // The preview shows an action once it has a label, as the published banner does.
      return { ...current, [slot]: next.label.trim() ? next : null };
    });
  };
  /** A field's name, and its mark while it is the one refused. */
  const field = (name: BannerField) => ({
    name,
    invalid: problem === name,
    ...(problem === name && { errorMessage: t('admin', `settings.banner.error.${errorKind(name)}`) }),
    ...(invalid === name && { autoFocus: true }),
  });
  const [primaryLabel, primaryHref] = [banner.primary?.label ?? '', banner.primary?.href ?? ''];
  const [linkLabel, linkHref] = [banner.link?.label ?? '', banner.link?.href ?? ''];

  return (
    <PageSection id="banner" title={t('admin', 'settings.banner')}>
      {/* A stored value the contract refuses is shown at its default; saving replaces it (core settings read.ts, write.ts). */}
      {unreadable && (
        <Notice role="alert" tone="warning">
          {t('admin', 'settings.banner.unreadable')}
        </Notice>
      )}
      <BannerPreviews
        banner={draft}
        labels={{
          light: { caption: t('admin', 'settings.banner.preview.light'), region: t('admin', 'settings.banner.preview.region.light') },
          dark: { caption: t('admin', 'settings.banner.preview.dark'), region: t('admin', 'settings.banner.preview.region.dark') },
        }}
        dismissLabel={t('shell', 'banner.dismiss')}
        brand={shell.brand}
      />
      <form
        className="pb-fields adm-banner"
        method="post"
        action={path}
        noValidate
        aria-labelledby="banner-title"
        onSubmit={(event) => {
          const checked = bannerPatch(fieldsOf(event.currentTarget));
          if ('field' in checked) {
            const form = event.currentTarget;
            event.preventDefault();
            // Drawn first, so the message is there to be brought into view with its field.
            flushSync(() => {
              setProblem(checked.field ?? undefined);
              setSaid('failed');
            });
            if (checked.field) toField(form, checked.field);
            return;
          }
          onSubmit(event);
        }}
      >
        {/* Enter never publishes a notice every page shows: in the colour field it applies the colour, as Mux's ColorField
            does. The intent is on Publish itself, so a post from anything else (NoEnterSubmit's fallback, with scripts
            off) names none and the server refuses it. */}
        <NoEnterSubmit />
        <Switch
          label={t('admin', 'settings.banner.enabled')}
          description={t('admin', 'settings.banner.enabled.hint')}
          name="banner.enabled"
          value="on"
          defaultSelected={banner.enabled}
          onChange={set('enabled')}
        />
        <TextField
          label={t('admin', 'settings.banner.title')}
          description={t('admin', 'settings.banner.title.hint')}
          {...field('banner.title')}
          defaultValue={banner.title}
          onChange={set('title')}
          maxLength={32}
          autoComplete="off"
        />
        <AreaField
          label={t('admin', 'settings.banner.message')}
          hint={t('admin', 'settings.banner.message.hint', { count: draft.message.length })}
          error={field('banner.message').errorMessage}
          name="banner.message"
          autoFocus={invalid === 'banner.message'}
          defaultValue={banner.message}
          onChange={(event) => set('message')(event.currentTarget.value)}
          maxLength={140}
          rows={3}
        />
        <div className="adm-pair">
          <TextField
            label={t('admin', 'settings.banner.primary.label')}
            {...field('banner.primary.label')}
            defaultValue={primaryLabel}
            onChange={action('primary', 'label')}
            maxLength={16}
            autoComplete="off"
          />
          <TextField
            label={t('admin', 'settings.banner.primary.href')}
            description={t('admin', 'settings.banner.href.hint')}
            {...field('banner.primary.href')}
            defaultValue={primaryHref}
            onChange={action('primary', 'href')}
            placeholder="/about"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        </div>
        <div className="adm-pair">
          <TextField
            label={t('admin', 'settings.banner.link.label')}
            {...field('banner.link.label')}
            defaultValue={linkLabel}
            onChange={action('link', 'label')}
            maxLength={16}
            autoComplete="off"
          />
          <TextField
            label={t('admin', 'settings.banner.link.href')}
            description={t('admin', 'settings.banner.href.hint')}
            {...field('banner.link.href')}
            defaultValue={linkHref}
            onChange={action('link', 'href')}
            placeholder="/rules"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        </div>
        <RadioGroup
          label={t('admin', 'settings.banner.tone')}
          orientation="horizontal"
          {...field('banner.tone')}
          defaultValue={banner.tone}
          onChange={set('tone')}
          options={bannerTones.map((tone) => ({ value: tone, label: t('admin', `settings.banner.tone.${tone}`) }))}
        />
        {/* Shown for Custom only (adm-banner__colour in -admin.css), by CSS, so it follows the choice with scripts off too. */}
        <div className="adm-banner__colour">
          <ColorField
            label={t('admin', 'settings.banner.colour')}
            description={t('admin', 'settings.banner.colour.hint')}
            {...field('banner.colour')}
            defaultValue={banner.colour}
            onChange={(value) => set('colour')(typeof value === 'string' ? value : '')}
          />
        </div>
        <div className="adm-pair">
          <RadioGroup
            label={t('admin', 'settings.banner.emphasis')}
            orientation="horizontal"
            {...field('banner.emphasis')}
            defaultValue={banner.emphasis}
            onChange={set('emphasis')}
            options={[
              { value: 'subtle', label: t('admin', 'settings.banner.emphasis.subtle') },
              { value: 'solid', label: t('admin', 'settings.banner.emphasis.solid') },
            ]}
          />
          <RadioGroup
            label={t('admin', 'settings.banner.align')}
            orientation="horizontal"
            {...field('banner.align')}
            defaultValue={banner.align}
            onChange={set('align')}
            options={[
              { value: 'center', label: t('admin', 'settings.banner.align.center') },
              { value: 'start', label: t('admin', 'settings.banner.align.start') },
            ]}
          />
        </div>
        <div className="adm-pair">
          <Select
            label={t('admin', 'settings.banner.icon')}
            {...field('banner.icon')}
            defaultValue={banner.icon}
            onChange={(value) => set('icon')(bannerIcons.find((icon) => icon === value) ?? 'none')}
            items={bannerIcons.map((icon) => ({ id: icon, label: t('admin', `settings.banner.icon.${icon}`) }))}
          />
          <Switch
            label={t('admin', 'settings.banner.dismissible')}
            description={t('admin', 'settings.banner.dismissible.hint')}
            name="banner.dismissible"
            value="on"
            defaultSelected={banner.dismissible}
            onChange={set('dismissible')}
          />
        </div>
        <div className="adm-publish" id="banner-answer">
          <Answer
            answer={said}
            saved={t('admin', banner.enabled ? 'settings.banner.published' : 'settings.banner.off')}
            rest={t('admin', 'settings.banner.publish.hint')}
          />
          <div className="adm-publish__buttons">
            {/* Needs scripts: the dismissal is this browser's cookie. Disabled until it has one for this banner. */}
            <Button
              variant="ghost"
              disabled={!hydrated || !banner.enabled || !dismissedHere}
              onActivate={() => showBannerAgain(banner.revision)}
            >
              {t('admin', 'settings.banner.showAgain')}
            </Button>
            <Button type="submit" name="intent" value="banner" variant="primary" pending={sending}>
              {t('admin', 'settings.banner.publish')}
            </Button>
          </div>
        </div>
      </form>
    </PageSection>
  );
}

/** Which of the banner's error messages a field takes. */
function errorKind(name: BannerField): 'message' | 'title' | 'colour' | 'label' | 'href' | 'choice' {
  switch (name) {
    case 'banner.message':
      return 'message';
    case 'banner.title':
      return 'title';
    case 'banner.colour':
      return 'colour';
    case 'banner.primary.label':
    case 'banner.link.label':
      return 'label';
    case 'banner.primary.href':
    case 'banner.link.href':
      return 'href';
    default:
      return 'choice';
  }
}
