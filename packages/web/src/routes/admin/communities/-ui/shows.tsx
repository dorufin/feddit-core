import { Button } from '@feddit-core/ui/components/button';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { Notice } from '@feddit-core/ui/components/notice';
import { RadioGroup } from '@feddit-core/ui/components/radio-group';
import { Text } from '@feddit-core/ui/components/text';
import { useRouter } from '@tanstack/react-router';
import { useId, useState, type FormEvent } from 'react';
import { translatePlural } from '../../../../i18n/translate.ts';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { PageSection } from '../../../../shell/page-section.tsx';
import { adminPaths } from '../../../../shell/paths.ts';
import { postForm } from '../../../c/-ui/removal-post.ts';
import type { Tab } from '../-read.ts';
import { refusal } from './errors.ts';

type Shows = Tab['homeShows'];
type Totals = NonNullable<Tab['totals']>;

/**
 * What Home shows (`home.shows`, which is saved here alone). A press asks first, with what it comes to in numbers;
 * without scripts the radios are a plain form with a button.
 */
export function HomeShows({ shows, totals, back }: { shows: Shows; totals: Totals; back: string }) {
  const { t, locale } = useTranslate();
  const [asking, setAsking] = useState(false);
  const { home, local } = totals;
  return (
    <PageSection title={t('home', 'shows.label')} hint={t('home', `shows.${shows}.hint`)}>
      <form method="post" action={adminPaths.communities} className="pb-fields">
        <input type="hidden" name="intent" value="shows" />
        <input type="hidden" name="back" value={back} />
        <RadioGroup<Shows>
          aria-label={t('home', 'shows.label')}
          name="shows"
          options={[
            { value: 'everything', label: t('home', 'shows.everything') },
            { value: 'chosen', label: t('home', 'shows.chosen') },
          ]}
          value={shows}
          onChange={(to) => setAsking(to !== shows)}
        />
        <div className="adm-no-script">
          <Button type="submit" variant="neutral">
            {t('home', 'shows.save')}
          </Button>
        </div>
      </form>
      {shows === 'chosen' && home === local && (
        <Notice tone="warning">
          {local === 0 ? t('home', 'shows.nothing') : translatePlural(locale, 'home', 'shows.onlyLocal', local)}
        </Notice>
      )}
      <SwitchDialog
        key={shows}
        to={shows === 'chosen' ? 'everything' : 'chosen'}
        totals={totals}
        open={asking}
        onClose={() => setAsking(false)}
      />
    </PageSection>
  );
}

function SwitchDialog({ to, totals, open, onClose }: { to: Shows; totals: Totals; open: boolean; onClose: () => void }) {
  const { t, locale } = useTranslate();
  const router = useRouter();
  const form = useId();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string>();
  const number = new Intl.NumberFormat(locale);
  const { all, home, off, local } = totals;
  const lines =
    to === 'chosen'
      ? [
          off > 0 && translatePlural(locale, 'home', 'switch.chosen.leave', off, { all: translatePlural(locale, 'home', 'count', all) }),
          translatePlural(locale, 'home', 'switch.chosen.stay', home, { local: number.format(local), chosen: number.format(home - local) }),
          t('home', 'switch.chosen.later'),
        ]
      : [off > 0 && translatePlural(locale, 'home', 'switch.everything.more', off), t('home', 'switch.everything.later')];
  const close = () => {
    if (busy) return;
    setRefused(undefined);
    onClose();
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    const answer = await postForm(event.currentTarget);
    if (answer.ok) {
      // Closed first: the page then draws the other choice, and this dialog's place is the next question's.
      onClose();
      await router.invalidate();
    } else setRefused(answer.error);
    setBusy(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t('home', `switch.${to}.title`)}
      actions={
        <>
          <Button variant="neutral" disabled={busy} onActivate={close}>
            {t('home', 'switch.cancel')}
          </Button>
          <Button variant="primary" type="submit" form={form} pending={busy}>
            {to === 'everything'
              ? t('home', 'switch.everything.confirm')
              : off > 0
                ? t('home', 'switch.chosen.confirm', { count: number.format(off) })
                : t('home', 'switch.chosen.confirm.none')}
          </Button>
        </>
      }
    >
      <form
        id={form}
        method="post"
        action={adminPaths.communities}
        className="ac-stack"
        aria-busy={busy}
        onSubmit={(event) => void submit(event)}
      >
        <input type="hidden" name="intent" value="shows" />
        <input type="hidden" name="shows" value={to} />
        <ul className="ac-lines">
          {lines.filter(Boolean).map((line) => (
            <li key={String(line)}>
              <Text>{line}</Text>
            </li>
          ))}
        </ul>
        {refused && (
          <Notice tone="danger" role="alert">
            {refusal(t, refused)}
          </Notice>
        )}
      </form>
    </Dialog>
  );
}
