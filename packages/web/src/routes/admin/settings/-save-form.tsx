import { checkSettings } from '@feddit-core/core/settings/check';
import type { SiteSettingKey, SiteSettingValue } from '@feddit-core/schema/site-settings';
import { Button } from '@feddit-core/ui/components/button';
import { Checkbox } from '@feddit-core/ui/components/checkbox';
import { Input } from '@feddit-core/ui/components/input';
import { TextField } from '@feddit-core/ui/components/text-field';
import { useState, type FormEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { PageSection } from '../../../shell/page-section.tsx';
import { Answer, type FormAnswer } from './-answer.tsx';
import { DisallowedNames } from './-disallowed-names.tsx';
import { savePatch } from './-form.ts';
import { fieldsOf, toField } from './-to-field.ts';
import { AreaField } from './-ui.tsx';

const path = '/admin/settings';
const namesKey = 'registration.disallowed_names';

/** The settings of a form that would be refused (core settings/check.ts, which the server runs too). */
const wrongIn = (form: HTMLFormElement): readonly string[] => checkSettings(savePatch(fieldsOf(form))).invalid;

/**
 * The Save form of /admin/settings: every section from Identity to Federation, and Save, in view at the window's
 * foot while any of them is (-settings.css). Hydrated, a Save with wrong values is stopped here, so nothing typed
 * is lost: each is marked, and the person is taken to the first. Posted as a plain form, the server refuses the first
 * it finds and the page opens at that field.
 */
export function SaveForm({
  values,
  accounts,
  host,
  answered,
  refused,
  typedNames,
  siteImages,
}: {
  values: { [K in SiteSettingKey]: SiteSettingValue<K> };
  accounts: number;
  host: string;
  /** What the server said to the last post. */
  answered: FormAnswer;
  /** The field it refused. */
  refused: string | undefined;
  /** The disallowed names it refused, when the address could carry them. */
  typedNames: string | undefined;
  /** The Logo and favicon section, which stands after Identity and is not part of what Save posts. */
  siteImages: ReactNode;
}) {
  const { t } = useTranslate();
  const [answer, setAnswer] = useState(answered);
  const [wrong, setWrong] = useState<readonly string[]>(refused ? [refused] : []);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    const form = event.currentTarget;
    const found = wrongIn(form);
    if (found.length === 0) return;
    event.preventDefault();
    // Drawn first, so the message is there to be brought into view with its field.
    flushSync(() => {
      setWrong(found);
      setAnswer('failed');
    });
    const first = [...new FormData(form).keys()].find((name) => found.includes(name));
    if (first) toField(form, first);
  };
  // Typing never starts a message; it ends one once the value is right.
  const typed = (event: FormEvent<HTMLFormElement>) => {
    if (answer === 'saved') setAnswer(null);
    if (wrong.length === 0) return;
    const still = wrongIn(event.currentTarget);
    setWrong(wrong.filter((key) => still.includes(key)));
  };
  /** A field's name, its error while it is refused, and focus as the page opens where the server refused it. */
  const field = (key: SiteSettingKey) => ({
    name: key,
    invalid: wrong.includes(key),
    ...(wrong.includes(key) && { errorMessage: t('admin', 'settings.invalid') }),
    ...(refused === key && { autoFocus: true }),
  });
  const area = (key: SiteSettingKey) => ({
    name: key,
    error: wrong.includes(key) ? t('admin', 'settings.invalid') : undefined,
    ...(refused === key && { autoFocus: true }),
  });
  return (
    <form
      className="pb-sections"
      method="post"
      action={path}
      noValidate
      aria-label={t('admin', 'settings.formLabel')}
      onSubmit={submit}
      onInput={typed}
    >
      <Input.Input type="hidden" name="intent" value="save" />
      <PageSection title={t('admin', 'settings.identity')}>
        <TextField
          label={t('admin', 'settings.name')}
          description={t('admin', 'settings.name.hint', { host })}
          {...field('site.name')}
          defaultValue={values['site.name']}
          maxLength={40}
          autoComplete="off"
        />
        <AreaField
          label={t('admin', 'settings.description')}
          hint={t('admin', 'settings.description.hint')}
          {...area('site.description')}
          defaultValue={values['site.description']}
          maxLength={500}
          rows={3}
        />
      </PageSection>
      {siteImages}
      <PageSection title={t('admin', 'settings.operator')} hint={t('admin', 'settings.operator.hint')}>
        <TextField
          label={t('admin', 'settings.operator.name')}
          {...field('operator.name')}
          defaultValue={values['operator.name']}
          maxLength={120}
          autoComplete="off"
        />
        <TextField
          label={t('admin', 'settings.contact.email')}
          {...field('contact.email')}
          type="email"
          defaultValue={values['contact.email']}
          autoComplete="off"
        />
        <AreaField
          label={t('admin', 'settings.operator.address')}
          {...area('operator.address')}
          defaultValue={values['operator.address']}
          maxLength={300}
          rows={3}
        />
        <TextField
          label={t('admin', 'settings.operator.jurisdiction')}
          {...field('operator.jurisdiction')}
          defaultValue={values['operator.jurisdiction']}
          maxLength={80}
          autoComplete="off"
        />
        <TextField
          label={t('admin', 'settings.operator.description')}
          description={t('admin', 'settings.operator.description.hint')}
          {...field('operator.description')}
          defaultValue={values['operator.description']}
          maxLength={120}
          autoComplete="off"
        />
        <TextField
          label={t('admin', 'settings.operator.hosting')}
          description={t('admin', 'settings.operator.hosting.hint')}
          {...field('operator.hosting')}
          defaultValue={values['operator.hosting']}
          maxLength={200}
          autoComplete="off"
        />
        <TextField
          label={t('admin', 'settings.operator.archive')}
          description={t('admin', 'settings.operator.archive.hint')}
          {...field('operator.archive_location')}
          defaultValue={values['operator.archive_location']}
          maxLength={200}
          autoComplete="off"
        />
      </PageSection>
      <PageSection title={t('admin', 'settings.legal')} hint={t('admin', 'settings.legal.hint')}>
        <AreaField
          label={t('admin', 'settings.legal.privacyLaw')}
          hint={t('admin', 'settings.legal.privacyLaw.hint')}
          {...area('legal.privacy_law_coverage')}
          defaultValue={values['legal.privacy_law_coverage']}
          maxLength={2000}
          rows={4}
        />
        <TextField
          label={t('admin', 'settings.legal.safetyLaw')}
          description={t('admin', 'settings.legal.safetyLaw.hint')}
          {...field('legal.online_safety_law')}
          defaultValue={values['legal.online_safety_law']}
          maxLength={300}
          autoComplete="off"
        />
        <TextField
          label={t('admin', 'settings.legal.regulator')}
          description={t('admin', 'settings.legal.regulator.hint')}
          {...field('legal.online_safety_regulator')}
          defaultValue={values['legal.online_safety_regulator']}
          maxLength={300}
          autoComplete="off"
        />
        <TextField
          label={t('admin', 'settings.legal.ageGuidance')}
          description={t('admin', 'settings.legal.ageGuidance.hint')}
          {...field('legal.age_assurance_guidance')}
          defaultValue={values['legal.age_assurance_guidance']}
          maxLength={300}
          autoComplete="off"
        />
        <TextField
          label={t('admin', 'settings.legal.ageLaw')}
          description={t('admin', 'settings.legal.ageLaw.hint')}
          {...field('legal.age_restriction_law')}
          defaultValue={values['legal.age_restriction_law']}
          maxLength={300}
          autoComplete="off"
        />
      </PageSection>
      <PageSection title={t('admin', 'settings.registration')}>
        <Input.Root invalid={wrong.includes('registration.cap')} defaultValue={String(values['registration.cap'])}>
          <Input.Label>{t('admin', 'settings.cap')}</Input.Label>
          <Input.Input
            className="adm-number"
            name="registration.cap"
            autoFocus={refused === 'registration.cap'}
            type="number"
            min={0}
            inputMode="numeric"
          />
          <Input.Description>{t('admin', 'settings.cap.used', { count: accounts, cap: values['registration.cap'] })}</Input.Description>
          {wrong.includes('registration.cap') && <Input.Error>{t('admin', 'settings.invalid')}</Input.Error>}
        </Input.Root>
        <DisallowedNames
          name={namesKey}
          saved={values[namesKey]}
          marked={wrong.includes(namesKey)}
          typed={typedNames}
          autoFocus={refused === namesKey}
        />
        <Checkbox
          {...field('communities.member_create')}
          value="on"
          defaultChecked={values['communities.member_create']}
          description={t('admin', 'settings.memberCreate.hint')}
        >
          {t('admin', 'settings.memberCreate')}
        </Checkbox>
      </PageSection>
      <PageSection title={t('admin', 'settings.posting')}>
        <Input.Root invalid={wrong.includes('posting.per_hour')} defaultValue={String(values['posting.per_hour'])}>
          <Input.Label>{t('admin', 'settings.perHour')}</Input.Label>
          <Input.Input
            className="adm-number"
            name="posting.per_hour"
            autoFocus={refused === 'posting.per_hour'}
            type="number"
            min={1}
            max={1000}
            inputMode="numeric"
          />
          <Input.Description>{t('admin', 'settings.perHour.hint')}</Input.Description>
          {wrong.includes('posting.per_hour') && <Input.Error>{t('admin', 'settings.invalid')}</Input.Error>}
        </Input.Root>
        <Input.Root invalid={wrong.includes('posting.wait_minutes')} defaultValue={String(values['posting.wait_minutes'])}>
          <Input.Label>{t('admin', 'settings.wait')}</Input.Label>
          <Input.Input
            className="adm-number"
            name="posting.wait_minutes"
            autoFocus={refused === 'posting.wait_minutes'}
            type="number"
            min={0}
            max={60}
            inputMode="numeric"
          />
          <Input.Description>{t('admin', 'settings.wait.hint')}</Input.Description>
          {wrong.includes('posting.wait_minutes') && <Input.Error>{t('admin', 'settings.invalid')}</Input.Error>}
        </Input.Root>
      </PageSection>
      <PageSection title={t('admin', 'settings.federation')}>
        <Checkbox
          {...field('remote_nsfw.accepted')}
          value="on"
          defaultChecked={values['remote_nsfw.accepted']}
          description={t('admin', 'settings.nsfw.hint')}
        >
          {t('admin', 'settings.nsfw')}
        </Checkbox>
        <AreaField
          label={t('admin', 'settings.trusted')}
          hint={t('admin', 'settings.trusted.hint')}
          {...area('modlog.trusted_instances')}
          defaultValue={values['modlog.trusted_instances'].join('\n')}
          rows={4}
          spellCheck={false}
        />
      </PageSection>
      <div className="adm-save">
        <Answer answer={answer} saved={t('admin', 'settings.saved')} rest={t('admin', 'settings.save.hint')} />
        <Button type="submit" variant="primary">
          {t('admin', 'settings.save')}
        </Button>
      </div>
    </form>
  );
}
