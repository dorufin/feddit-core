import { Time } from '@feddit-core/ui/components/time';
import type { ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { PageHeader } from '../../../shell/view-header.tsx';

/**
 * One task on its own page (sign in, sign up, two-factor, reset, verify, an invite), in the Commons
 * frame's centre column: the page's name in the frame's bar (its route sets `staticData: ownHeader`), then
 * the form, flat on the page (the mock's form layout, `auth.css`). `state` names which of a page's outcomes
 * is shown.
 */
export function AuthPage({ title, state, children }: { title: string; state?: string; children: ReactNode }) {
  return (
    <main className="pb-page auth-page auth-body" data-state={state}>
      <PageHeader title={title} />
      {children}
    </main>
  );
}

/**
 * The end of a form, over a rule: its submit first, then its other ways on (`aside`) as buttons, `neutral`
 * at the submit's size, all grouped at the start; on a phone they wrap. `lead` goes under the row: a
 * lead-in sentence and its button (LeadIn), as "No account?" then Sign up with an invite.
 */
export function FormActions({ aside, lead, children }: { aside?: ReactNode; lead?: ReactNode; children?: ReactNode }) {
  return (
    <>
      <div className="auth-actions">
        {children}
        {aside}
      </div>
      {lead}
    </>
  );
}

/** A moment's date as a `<time>`, in the visitor's zone (inside a message, through `rich`). */
export function useDate() {
  const { locale } = useTranslate();
  return (iso: string) => <Time iso={iso} locale={locale} format="date" />;
}
