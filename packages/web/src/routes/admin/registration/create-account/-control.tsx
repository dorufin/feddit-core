import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { lazy, Suspense, useState, type MouseEvent } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { createAccountPath } from './-shared.ts';

// The Mux Dialog with the form costs more than the tab's payload budget has left, so it loads on the first press.
const loadDialog = () => import('./-dialog.tsx');
const CreateAccountDialog = lazy(loadDialog);

/**
 * Create account on the Registration and invites tab: a link to the form's own page, which a plain press opens as
 * a dialog instead (as the Report control does). Without scripts, or if the dialog cannot load, it goes to the page.
 */
export function CreateAccount({ paused, origin, onMade }: { paused: boolean; origin: string; onMade: () => void }) {
  const { t } = useTranslate();
  const [open, setOpen] = useState(false);

  function show(event: MouseEvent<HTMLElement>) {
    // A new tab or a modified click keeps the link's own behaviour.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // Awaited before the dialog renders, so a chunk that fails to load never reaches the page's error boundary.
    loadDialog().then(
      () => setOpen(true),
      () => window.location.assign(createAccountPath),
    );
  }

  return (
    <>
      <ButtonLink href={createAccountPath} variant="neutral" onClick={show}>
        {t('invites', 'account.create')}
      </ButtonLink>
      {open && (
        <Suspense fallback={null}>
          <CreateAccountDialog
            paused={paused}
            origin={origin}
            onClose={(made) => {
              setOpen(false);
              if (made) onMade();
            }}
          />
        </Suspense>
      )}
    </>
  );
}
