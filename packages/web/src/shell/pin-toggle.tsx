import type { ActorRef } from '@feddit-core/schema/views';
import { useConfirmMotion } from '@feddit-core/ui/components/confirm-motion.ts';
import { StarIcon } from '@feddit-core/ui/components/icons';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { ToggleButton } from '@feddit-core/ui/components/toggle-button-group';
import { Tooltip } from '@feddit-core/ui/components/tooltip';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslate } from '../i18n/use-translate.ts';
import { communityLabel } from './community-label.ts';
import type { SidebarCommunity } from './data.ts';
import { pinErrorKey, usePinAction, type PinFields, type PinPlace } from './pin-post.ts';
import { usePrefs } from './prefs.tsx';

// The star that keeps a community on top of the viewer's own: one control for the sidebar's rows
// (sidebar-communities.tsx) and the directory's (routes/communities/-ui/pin-controls.tsx), and the order the starred
// ones stand in. In code, the data and the API a starred community is a pinned one. The star is a form that posts to
// /communities/pins and works without scripts (303 back to `next`); hydrated, it posts by fetch.

type Named = { community: SidebarCommunity; label: string };

/**
 * The viewer's communities with their names, the starred ones apart: those from A to Z, or in the viewer's own order (the
 * stored one) when their settings say so (`prefs.starred`), and the rest from A to Z.
 */
export function usePinOrder(communities: readonly SidebarCommunity[]): { by: 'az' | 'mine'; pinned: Named[]; rest: Named[] } {
  const { locale } = useTranslate();
  const by = usePrefs().prefs.starred;
  const collator = new Intl.Collator(locale);
  const all = communities
    .map((community) => ({ community, label: communityLabel(community) }))
    .sort((a, b) => collator.compare(a.label, b.label));
  const pinned = all.filter(({ community }) => community.pinned);
  if (by === 'mine') pinned.sort((a, b) => (a.community.pinPosition ?? 0) - (b.community.pinPosition ?? 0));
  return { by, pinned, rest: all.filter(({ community }) => !community.pinned) };
}

/**
 * A form for one pin action; hydrated it posts by fetch and calls `done` once the data has reloaded. `clear`
 * empties the status it reports to as it starts, so one action's words are said once and a repeat again.
 */
export function PinActionForm({
  fields,
  next,
  run,
  done,
  clear,
  children,
}: {
  fields: PinFields;
  next: string;
  run: (fields: PinFields, done?: (place: PinPlace | null) => void) => Promise<void>;
  done?: (place: PinPlace | null) => void;
  clear?: () => void;
  children: ReactNode;
}) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clear?.();
    void run(fields, done);
  };
  return (
    <form method="post" action="/communities/pins" className="pb-star__form" onSubmit={submit}>
      <input type="hidden" name="community" value={fields.community} />
      <input type="hidden" name="intent" value={fields.intent} />
      {fields.intent === 'move' && <input type="hidden" name="direction" value={fields.direction} />}
      <input type="hidden" name="next" value={next} />
      {children}
    </form>
  );
}

/**
 * The star as Mux's quiet ToggleButton: named "Star" and the community, `aria-pressed` for whether it is on, an
 * outline off and filled on, with Tooltip's hint. A submit button, for the form around it. Once a press's change
 * shows, the star tilts in or settles, as the follow bell answers (confirm-motion.ts).
 */
export function PinButton({
  pinned,
  name,
  busy = false,
  id,
  describedBy,
}: {
  pinned: boolean;
  name: string;
  busy?: boolean;
  id?: string;
  describedBy?: string;
}) {
  const { t } = useTranslate();
  const confirm = useConfirmMotion(pinned, busy);
  return (
    <Tooltip
      content={t('pins', 'pins.tooltip')}
      trigger={
        <ToggleButton
          id={id}
          type="submit"
          variant="quiet"
          size="sm"
          selected={pinned}
          className="pb-star"
          data-pinned={pinned || undefined}
          aria-label={t('pins', 'pins.pin', { name })}
          aria-describedby={describedBy}
          aria-disabled={busy || undefined}
          {...confirm}
        >
          <StarIcon />
        </ToggleButton>
      }
    />
  );
}

/**
 * The star (PinButton) in a form of its own. It says what it did in a status of its own beside it, unless `onStatus` takes
 * the words (the starred group, whose row goes away), and then `onDone` says where focus goes.
 */
export function PinToggle({
  community,
  pinned,
  next,
  id,
  describedBy,
  onStatus,
  onDone,
}: {
  community: ActorRef;
  pinned: boolean;
  next: string;
  id?: string;
  describedBy?: string;
  onStatus?: (message: string) => void;
  onDone?: () => void;
}) {
  const { t } = useTranslate();
  const action = usePinAction();
  const [status, setStatus] = useState('');
  const name = communityLabel(community);
  const done = () => {
    (onStatus ?? setStatus)(t('pins', pinned ? 'pins.unpinned' : 'pins.pinned', { name }));
    onDone?.();
  };
  return (
    <PinActionForm
      fields={{ community: community.id, intent: pinned ? 'unpin' : 'pin' }}
      next={next}
      run={action.run}
      done={done}
      clear={() => (onStatus ?? setStatus)('')}
    >
      <PinButton pinned={pinned} name={name} busy={action.busy} id={id} describedBy={describedBy} />
      {!onStatus && (
        <Text role="status" className="pb-sr">
          {status}
        </Text>
      )}
      {action.error && (
        <Notice tone="danger" role="alert" className="pb-star__error">
          {t('pins', pinErrorKey(action.error))}
        </Notice>
      )}
    </PinActionForm>
  );
}
