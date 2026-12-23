import { Button } from '@feddit-core/ui/components/button';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { Handle, neutraliseBidi } from '@feddit-core/ui/components/handle';
import { LinkedDisclosure } from '@feddit-core/ui/components/linked-disclosure';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { TextField } from '@feddit-core/ui/components/text-field';
import { useRouter } from '@tanstack/react-router';
import { useId, useState, type FormEvent } from 'react';
import { translatePlural } from '../../../i18n/translate.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { removalErrorKey } from '../-errors.ts';
import type { CommunityPageData } from '../-load.ts';
import { focusSoon, postForm } from './removal-post.ts';

// A site admin removes the community from this site: what it does, said before it is done, and why, which
// only admins read. A dialog from the aside's Admin panel or the header's More menu, or without scripts the same form in place.

/** The address at which the server renders the form in place open (`?remove=1`), and its id for the fragment. */
export const removeFormId = 'remove-community';

type RemoveProps = {
  /** The community, as its page has it or as the admins' list does (`remote`: on another server). */
  data: Pick<CommunityPageData, 'title' | 'membersHere'> & { address: string; remote: unknown };
  /** Its page, which takes the form. */
  path: string;
  /** The page to come back to, where that is not the community's. */
  back?: string | undefined;
};

function RemoveFields({ data, back }: Pick<RemoveProps, 'data' | 'back'>) {
  const { t, locale } = useTranslate();
  const members = data.membersHere ?? 0;
  const lines = [
    t('communities', 'remove.closes'),
    ...(members > 0 ? [translatePlural(locale, 'communities', 'remove.members', members)] : []),
    t('communities', data.remote ? 'remove.remote' : 'remove.local'),
    t('communities', 'remove.kept'),
  ];
  return (
    <>
      <input type="hidden" name="intent" value="remove" />
      {back && <input type="hidden" name="redirect" value={back} />}
      <Text as="p" size="sm">
        <Handle prefix="!" handle={data.address} />
      </Text>
      <ul className="cm-remove__lines">
        {lines.map((line) => (
          <li key={line}>
            <Text>{line}</Text>
          </li>
        ))}
      </ul>
      <TextField
        name="reason"
        label={t('communities', 'remove.reason')}
        description={t('communities', 'remove.reasonHint')}
        maxLength={10_000}
        autoComplete="off"
      />
    </>
  );
}

/** The confirm step. Once the community is gone its page says so in place, with Restore focused; `onRemoved` does something else. */
export function RemoveDialog({
  data,
  path,
  back,
  open,
  onClose,
  onRemoved,
}: RemoveProps & { open: boolean; onClose: () => void; onRemoved?: () => void }) {
  const { t } = useTranslate();
  const router = useRouter();
  const form = useId();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string>();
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
      onClose();
      if (onRemoved) onRemoved();
      else {
        await router.invalidate();
        focusSoon('[data-act="restore"]');
      }
    } else setRefused(answer.error);
    setBusy(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t('communities', 'remove.title', { title: neutraliseBidi(data.title, '') })}
      actions={
        <>
          <Button variant="neutral" disabled={busy} onActivate={close}>
            {t('communities', 'remove.cancel')}
          </Button>
          <Button variant="danger" type="submit" form={form} pending={busy}>
            {t('communities', 'remove.action')}
          </Button>
        </>
      }
    >
      <form id={form} method="post" action={path} className="cm-remove" aria-busy={busy} onSubmit={(event) => void submit(event)}>
        <RemoveFields data={data} back={back} />
        {refused && (
          <Notice tone="danger" role="alert">
            {t('communities', removalErrorKey(refused))}
          </Notice>
        )}
      </form>
    </Dialog>
  );
}

/** The same form as a disclosure under the header, for a browser without scripts (community-menu.tsx). */
export function RemoveInPlace({ data, path, back, open }: RemoveProps & { open: boolean }) {
  const { t } = useTranslate();
  return (
    <LinkedDisclosure
      id={removeFormId}
      title={t('communities', 'remove.action')}
      openHref={`${path}?remove=1#${removeFormId}`}
      defaultExpanded={open}
      className="cm-remove__in-place"
    >
      <form method="post" action={path} className="cm-remove">
        <RemoveFields data={data} back={back} />
        <div>
          <Button variant="danger" type="submit">
            {t('communities', 'remove.action')}
          </Button>
        </div>
      </form>
    </LinkedDisclosure>
  );
}
