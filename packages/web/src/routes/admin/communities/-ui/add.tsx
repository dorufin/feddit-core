import { Badge, type BadgeTone } from '@feddit-core/ui/components/badge';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { BidiText, Handle } from '@feddit-core/ui/components/handle';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { TextField } from '@feddit-core/ui/components/text-field';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { PageSection } from '../../../../shell/page-section.tsx';
import { adminPaths } from '../../../../shell/paths.ts';
import { postForm } from '../../../c/-ui/removal-post.ts';
import { AreaField } from '../../settings/-ui.tsx';
import { loadAdding } from '../-load.ts';
import type { Tab } from '../-read.ts';
import type { Add } from '../-shared.ts';
import { storeSeen } from '../-seen.ts';
import { refusal, refusedField } from './errors.ts';

// Adding communities: one box for one address or a whole list, then what became of each. The worker adds them, so
// it goes on with the page closed. Both parts show in a dialog, or without scripts in a section of the page.

type Line = Add['lines'][number];

const tones: Record<Line['state'], BadgeTone> = {
  queued: 'neutral',
  looking: 'neutral',
  joined: 'success',
  waiting: 'warning',
  already: 'neutral',
  not_found: 'danger',
  not_community: 'danger',
  removed: 'danger',
  failed: 'danger',
};
/** What needs a look first, once all have ended. */
const rank: readonly Line['state'][] = ['failed', 'not_found', 'not_community', 'removed', 'waiting', 'joined', 'already'];

/** What is asked again only after minutes needs no question every other second. */
const ASK_MS = 2_000;
const ASK_SLOWLY_MS = 15_000;

/**
 * The list being added, from the page's data (`loaded`) and then asked after until its last line has ended
 * (`onDone`), while the tab is in front.
 */
export function useAdding(loaded: Add | null, onDone: () => void) {
  const [from, setFrom] = useState(loaded);
  const [add, setAdd] = useState(loaded);
  const [seen, setSeen] = useState<string>();
  // The page's data came again: the list as it is in there.
  if (loaded !== from) {
    setFrom(loaded);
    // Not the one just dismissed, from an answer that was on its way.
    if (loaded && loaded.id !== seen) setAdd(loaded);
  }
  const done = useRef(onDone);
  useEffect(() => void (done.current = onDone));
  useEffect(() => {
    if (!add || add.finishedAt) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let live = true;
    const pause = add.lines.some(({ state, reason }) => state === 'looking' || (state === 'queued' && !reason)) ? ASK_MS : ASK_SLOWLY_MS;
    const wait = (ms: number) => {
      clearTimeout(timer);
      if (document.visibilityState === 'visible') timer = setTimeout(() => void ask(), ms);
    };
    const ask = async () => {
      const next = await loadAdding({ data: { id: add.id } }).catch(() => undefined);
      if (!live) return;
      if (next === undefined) return wait(ASK_SLOWLY_MS);
      setAdd(next);
      if (!next || next.finishedAt) done.current();
    };
    const seen = () => wait(0);
    wait(pause);
    document.addEventListener('visibilitychange', seen);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [add]);
  /** Its outcome has been seen: this browser shows it no more. */
  const dismiss = (id: string) => {
    storeSeen(id);
    setSeen(id);
    setAdd(null);
  };
  return { add, setAdd, dismiss };
}

/** The server an address names: after a handle's last @, or a link's. */
const hostIn = (address: string) => URL.parse(address)?.host || address.slice(address.lastIndexOf('@') + 1);

function useWhy() {
  const { t } = useTranslate();
  return ({ address, state, reason, detail }: Line): string | null => {
    const host = hostIn(address);
    if (state === 'queued') return reason ? t('home', 'line.why.queued', { host }) : null;
    if (state === 'waiting' || state === 'not_found') return t('home', `line.why.${state}`, { host });
    if (state === 'removed') return t('home', 'line.why.removed');
    if (reason === 'home.address_invalid') return t('home', 'line.why.address');
    if (reason === 'peer.unreachable') return t('home', 'line.why.unreachable', { host });
    if (reason === 'home.join_refused') return t('home', 'line.why.refused', { host });
    if (reason === 'instance.blocked') return t('home', 'line.why.blocked', { host });
    // Anything rarer in the API's words.
    return detail;
  };
}

const Progress = ({ add }: { add: Add }) => useTranslate().t('home', 'add.progress', { done: add.done, total: add.total });

/** Each address and what became of it: in the order given while it runs, then what needs a look first. */
function Outcomes({ add }: { add: Add }) {
  const { t } = useTranslate();
  const why = useWhy();
  const lines = add.finishedAt ? add.lines.toSorted((a, b) => rank.indexOf(a.state) - rank.indexOf(b.state)) : add.lines;
  return (
    <div className="ac-stack">
      <Text as="p" size="sm" color="muted" role="status">
        <Progress add={add} />
      </Text>
      <ul className="ac-outcomes" aria-label={t('home', 'add.addresses')} tabIndex={0}>
        {lines.map((line) => {
          const text = why(line);
          const handle =
            line.community?.handle ?? (/^[!@]?[^\s/@]+@[^\s/@]+$/.test(line.address) ? line.address.replace(/^[!@]/, '') : null);
          return (
            <li key={line.address}>
              <span className="ac-outcomes__what">
                <Text size="sm">{handle ? <Handle prefix="!" handle={handle} /> : <BidiText text={line.address} />}</Text>
                {text && (
                  <Text size="sm" color="muted">
                    <BidiText text={text} />
                  </Text>
                )}
              </span>
              <Badge tone={tones[line.state]}>{t('home', `line.${line.state}`)}</Badge>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type FieldsProps = Pick<Tab, 'host' | 'account' | 'homeShows'> & {
  /** The addresses it starts with. */
  start: string;
  /** The account's name as typed in a form that came back. */
  startAccount?: string | undefined;
  back: string;
  error: string | undefined;
  onCorrected?: () => void;
};

function Fields({ host, account, homeShows, start, startAccount, back, error, onCorrected }: FieldsProps) {
  const { t } = useTranslate();
  const field = refusedField(error);
  const message = error && refusal(t, error);
  return (
    <>
      <input type="hidden" name="intent" value="add" />
      <input type="hidden" name="back" value={back} />
      {message && !field && (
        <Notice tone="danger" role="alert">
          {message}
        </Notice>
      )}
      <AreaField
        name="addresses"
        label={t('home', 'add.addresses')}
        hint={t('home', 'add.addresses.hint')}
        error={field === 'addresses' ? message : undefined}
        defaultValue={start}
        onText={() => field === 'addresses' && onCorrected?.()}
        rows={6}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
      />
      {account === null && (
        <TextField
          name="account"
          label={t('home', 'add.account')}
          description={t('home', 'add.account.hint', { host })}
          // The server's own first name is the usual choice: feddit for feddit.com.
          defaultValue={startAccount ?? host.split('.')[0]!.replace(/\W/g, '_')}
          onChange={() => field === 'account' && onCorrected?.()}
          invalid={field === 'account'}
          errorMessage={message}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
      )}
      <Text as="p">{account === null ? t('home', `add.whatFirst.${homeShows}`) : t('home', `add.what.${homeShows}`, { account })}</Text>
    </>
  );
}

/** The form, then the list it made, until it is closed. `onAdded` takes the list's page address and gives the list. */
export function AddDialog({
  open,
  add,
  onAdded,
  onClose,
  ...fields
}: Omit<FieldsProps, 'error' | 'onCorrected'> & {
  open: boolean;
  add: Add | null;
  onAdded: (href: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslate();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const end = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const field = refusedField(error);
  const focusField = (name: string) => {
    const control = form.current?.elements.namedItem(name);
    if (control instanceof HTMLElement) control.focus();
  };
  // The field a refusal is about; and once the form gives way to the list, the button that is left.
  useEffect(() => {
    if (field) focusField(field);
  }, [field]);
  const listed = add !== null;
  const was = useRef(listed);
  useEffect(() => {
    if (listed && !was.current && open) end.current?.focus();
    was.current = listed;
  }, [listed, open]);

  const close = () => {
    if (busy) return;
    setError(undefined);
    onClose();
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const answer = await postForm(event.currentTarget);
    if (answer.ok) await onAdded(answer.redirect ?? fields.back);
    else setError(answer.error);
    setBusy(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t('home', 'add')}
      actions={
        add ? (
          <Button ref={end} variant={add.finishedAt ? 'primary' : 'neutral'} onActivate={close}>
            {t('home', add.finishedAt ? 'add.done' : 'add.close')}
          </Button>
        ) : (
          <>
            <Button variant="neutral" disabled={busy} onActivate={close}>
              {t('home', 'add.cancel')}
            </Button>
            <Button variant="primary" type="submit" form={id} pending={busy}>
              {t('home', 'add.submit')}
            </Button>
          </>
        )
      }
    >
      {add ? (
        <div className="ac-stack">
          <Outcomes add={add} />
          {!add.finishedAt && <Text as="p">{t('home', 'add.carriesOn')}</Text>}
        </div>
      ) : (
        <form
          ref={form}
          id={id}
          method="post"
          action={adminPaths.communities}
          className="ac-stack"
          noValidate
          aria-busy={busy}
          onSubmit={(event) => void submit(event)}
        >
          <Fields {...fields} error={error} onCorrected={() => setError(undefined)} />
        </form>
      )}
    </Dialog>
  );
}

/** The page's own line while a list is being added with its dialog closed, and until its outcome has been seen. */
export function AddingNotice({ add, onShow }: { add: Add; onShow: () => void }) {
  const { t } = useTranslate();
  return (
    <Notice
      role="status"
      tone={add.finishedAt ? 'success' : 'neutral'}
      action={
        <Button size="sm" variant="neutral" onActivate={onShow}>
          {t('home', 'add.show')}
        </Button>
      }
    >
      <Progress add={add} />
    </Notice>
  );
}

/** The same two parts in the page, for a browser without scripts: `again`, or a reload, says how the list goes. */
export function AddInPlace({ add, again, ...fields }: Omit<FieldsProps, 'onCorrected'> & { add: Add | null; again: string }) {
  const { t } = useTranslate();
  return (
    <PageSection title={t('home', 'add')}>
      {add ? (
        <>
          <Outcomes add={add} />
          {!add.finishedAt && <Text as="p">{t('home', 'add.reload')}</Text>}
          {add.finishedAt ? (
            <form method="post" action={adminPaths.communities}>
              <input type="hidden" name="intent" value="seen" />
              <input type="hidden" name="list" value={add.id} />
              <input type="hidden" name="back" value={fields.back} />
              <Button type="submit" variant="neutral">
                {t('home', 'add.done')}
              </Button>
            </form>
          ) : (
            <div>
              <ButtonLink href={again} variant="neutral">
                {t('home', 'add.reload.action')}
              </ButtonLink>
            </div>
          )}
        </>
      ) : (
        <form method="post" action={adminPaths.communities} className="ac-stack">
          <Fields {...fields} />
          <div className="ac-tools">
            <Button variant="primary" type="submit">
              {t('home', 'add.submit')}
            </Button>
            <ButtonLink href={fields.back} variant="neutral">
              {t('home', 'add.cancel')}
            </ButtonLink>
          </div>
        </form>
      )}
    </PageSection>
  );
}
