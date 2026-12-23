import type { ReportForm } from '@feddit-core/core/reports/form';
import type { RefusalReason } from '@feddit-core/schema/refusal';
import { ButtonLink, type ButtonLinkSize } from '@feddit-core/ui/components/button-link';
import { lazy, Suspense, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { loadReportForm } from '../-load.ts';
import './report.css';

type Target = { kind: 'post' | 'comment' | 'actor'; id: string };
export type Loaded = { form: ReportForm } | { reason: RefusalReason };

// The Mux Dialog with the form in it is split out and loaded on the first click (or earlier, by
// preloadReportDialog): the Dialog and the RadioGroup cost about 48 and 48 kB gzip, which every
// page that offers Report would otherwise pay. useReportDialog awaits the import itself before rendering the lazy component, so a
// chunk that fails to load is caught there and never reaches the page's error boundary.
const loadDialog = () => import('./report-dialog.tsx');
const ReportDialog = lazy(loadDialog);

/**
 * Fetches the dialog's code ahead of a show, so a hover card's Report, which closes the card as it
 * is chosen, opens the dialog without a wait. A failure is left to the show, which falls back to
 * the form page.
 */
export const preloadReportDialog = () => void loadDialog().catch(() => {});

// The one control on the page whose dialog is open or on its way. Another control's Report chosen
// while the code loads takes over, so two dialogs never mount at once.
let active: string | null = null;
const listeners = new Set<() => void>();
function activate(key: string | null) {
  active = key;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The href of the report form page for `target`, where a click goes without scripts or when the dialog cannot load. */
export const reportHref = (target: Target, back: string) => `/report?${new URLSearchParams({ kind: target.kind, id: target.id, back })}`;

/**
 * The report form in the Mux Dialog, opened from code: `show` loads the dialog's code and the form's
 * data (fetched on the first show for a target, not with the page), and falls back to the form page
 * if either fails. `dialog` is what to render where the dialog lives, and `pending` is true from a
 * show until the dialog is there. One dialog on the page at a time: a show from another control, or for
 * another target (a thread's one menu), takes over.
 */
export function useReportDialog() {
  const key = useId();
  const mine = useSyncExternalStore(
    subscribe,
    () => active === key,
    () => false,
  );
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState<{ target: Target; back: string; loaded: Loaded | null } | null>(null);
  /** The target last asked for: a show for an earlier one does nothing more. */
  const wanted = useRef<Target>(null);
  // A control that leaves the page (a client navigation while its code loads) gives up its turn.
  useEffect(
    () => () => {
      if (active === key) activate(null);
    },
    [key],
  );

  async function show(target: Target, back: string) {
    if (active === key && wanted.current?.kind === target.kind && wanted.current.id === target.id) return;
    wanted.current = target;
    activate(key);
    const latest = () => active === key && wanted.current === target;
    /** Navigates to the form page, unless another show has taken over since the press. */
    const fallBack = () => {
      if (latest()) window.location.assign(reportHref(target, back));
    };
    const same = shown?.target.kind === target.kind && shown.target.id === target.id && shown.loaded;
    if (!same) setShown({ target, back, loaded: null });
    const form = same ? undefined : loadReportForm({ data: { kind: target.kind, id: target.id } });
    try {
      await loadDialog();
    } catch {
      return fallBack();
    }
    if (!latest()) return;
    setReady(true);
    if (!form) return;
    try {
      const result = await form;
      let loaded: Loaded;
      if (result.ok) {
        const { ok: _ok, back: _back, ...rest } = result;
        loaded = { form: rest };
      } else loaded = { reason: result.reason };
      setShown((current) => (current?.target === target ? { ...current, loaded } : current));
    } catch {
      fallBack();
    }
  }

  function close() {
    if (active === key) activate(null);
  }

  return {
    show,
    pending: mine && !ready,
    dialog: mine && ready && shown && (
      <Suspense fallback={null}>
        <ReportDialog loaded={shown.loaded} back={shown.back} onClose={close} />
      </Suspense>
    ),
  };
}

/**
 * The Report control of every slot, for a browser without scripts: a link to the form page that looks like a Mux
 * Button (with scripts each surface's More menu has Report, by useReportDialog). `look` matches the Block button
 * beside it (BlockAction's looks): `row` is
 * a ghost small button, as in a post's action row (a comment's passes its own `size`); `card` a neutral one, as on a
 * profile card or a community header.
 */
export function ReportControl({
  target,
  back,
  look = 'row',
  size = look === 'row' ? 'sm' : 'md',
}: {
  target: Target;
  back: string;
  look?: 'row' | 'card';
  size?: ButtonLinkSize | undefined;
}) {
  const { t } = useTranslate();
  return (
    <ButtonLink href={reportHref(target, back)} variant={look === 'row' ? 'ghost' : 'neutral'} size={size}>
      {t('reports', 'form.open')}
    </ButtonLink>
  );
}
