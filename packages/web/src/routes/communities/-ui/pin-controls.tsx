import type { ShellCommunity } from '@feddit-core/schema/views';
import { CommunityList, type CommunityListItem, type CommunityView } from '@feddit-core/ui/components/community-list';
import { BidiText, Handle } from '@feddit-core/ui/components/handle';
import { IconButton } from '@feddit-core/ui/components/icon-button';
import { ChevronDown, ChevronUpIcon } from '@feddit-core/ui/components/icons';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { Reorder, type Moved } from '@feddit-core/ui/motion/reorder';
import { getRouteApi } from '@tanstack/react-router';
import { useId, useRef } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { communityLabel } from '../../../shell/community-label.ts';
import type { SidebarCommunity } from '../../../shell/data.ts';
import { communityPath } from '../../../shell/paths.ts';
import { pinErrorKey, usePinAction, type PinPlace } from '../../../shell/pin-post.ts';
import { PinActionForm, PinToggle, usePinOrder } from '../../../shell/pin-toggle.tsx';
import { usePrefs } from '../../../shell/prefs.tsx';
import { stillAt } from '../../../shell/still-at.ts';

// The directory's starred group (Commons, notes/community.md "Pin" and "The pinned group"): above the list, the
// viewer's starred communities in the sidebar's order, each with its star (shell/pin-toggle.tsx, which the rows of the
// list have too, before Join) and, in the viewer's own order, Move up and Move down. The moves are forms that post to
// /communities/pins and work without scripts (303 back to `next`); hydrated, they post by fetch, lock while pending,
// keep focus where it was and say what changed in a polite status, and the row glides to its place. No drag: the
// chevrons are the way (see the lane's report).

const root = getRouteApi('__root__');

/** The viewer's starred communities as the shell has them, in the sidebar's order; none when signed out. */
export function useShellPins(): SidebarCommunity[] {
  const shell = root.useLoaderData({ select: ({ shell }) => shell });
  return usePinOrder([...shell.local, ...shell.remote]).pinned.map(({ community }) => community);
}

/** Move up or Move down as a ghost IconButton, a submit button for the form around it. */
export function MoveButton({
  way,
  name,
  disabled = false,
  busy = false,
  id,
}: {
  way: 'up' | 'down';
  name: string;
  disabled?: boolean;
  busy?: boolean;
  id?: string;
}) {
  const { t } = useTranslate();
  return (
    <IconButton
      id={id}
      type="submit"
      variant="ghost"
      size="sm"
      className="dir-pin__move"
      disabled={disabled}
      pending={busy}
      aria-label={t('pins', way === 'up' ? 'pins.moveUp' : 'pins.moveDown', { name })}
    >
      {way === 'up' ? <ChevronUpIcon /> : <ChevronDown />}
    </IconButton>
  );
}

/** The id of a directory row's star, where focus goes when the starred group's copy of the row goes away. */
export const rowPinId = (communityId: string) => `dir-pin-${communityId}`;

/** Move up and Move down for one starred row, each its own form; the ends are disabled. */
function MoveButtons({
  community,
  place,
  total,
  next,
  idFor,
  onStatus,
  onMove,
}: {
  community: ShellCommunity;
  place: number;
  total: number;
  next: string;
  idFor: (id: string, way: 'up' | 'down') => string;
  onStatus: (message: string) => void;
  /** The move is made, and about to be drawn. */
  onMove: (id: string) => void;
}) {
  const { t } = useTranslate();
  const action = usePinAction(() => onMove(community.id));
  const name = communityLabel(community);
  // After the reload the row is where the move committed it: focus the same button, or the other one once
  // that end disables it, and say the committed place (a stale page may have drawn another).
  // The row is in view already (Reorder); while it glides, focus would scroll to where it was.
  const done = (way: 'up' | 'down') => (at: PinPlace | null) => {
    if (!at) return;
    const keep = way === 'up' ? at.position > 0 : at.position < at.order.length - 1;
    const button = (which: 'up' | 'down') => document.getElementById(idFor(community.id, which));
    if (stillAt(button('up'), button('down'))) button(keep ? way : way === 'up' ? 'down' : 'up')?.focus({ preventScroll: true });
    onStatus(t('pins', 'pins.place', { name, place: at.position + 1, total: at.order.length }));
  };
  const button = (way: 'up' | 'down') => {
    return (
      <PinActionForm
        fields={{ community: community.id, intent: 'move', direction: way }}
        next={next}
        run={action.run}
        done={done(way)}
        clear={() => onStatus('')}
      >
        <MoveButton
          way={way}
          name={name}
          id={idFor(community.id, way)}
          disabled={way === 'up' ? place === 0 : place === total - 1}
          busy={action.busy}
        />
      </PinActionForm>
    );
  };
  return (
    <>
      {button('up')}
      {button('down')}
      {action.error && (
        <Notice tone="danger" role="alert" className="pb-star__error">
          {t('pins', pinErrorKey(action.error))}
        </Notice>
      )}
    </>
  );
}

/**
 * The viewer's starred communities above the directory, in their order (the sidebar's), in the view the page shows: each
 * with its star, and with Move up and Move down when that order is their own, unless `movable` is false (the page leaves a
 * starred one out). `onStatus` takes the words of where a row went, for a polite status the page keeps outside the group,
 * as the group goes with its last star.
 */
export function PinnedGroup({
  pinned,
  movable = true,
  view,
  next,
  onStatus,
}: {
  pinned: readonly SidebarCommunity[];
  movable?: boolean;
  view: CommunityView;
  next: string;
  onStatus: (message: string) => void;
}) {
  const { t } = useTranslate();
  const prefix = useId();
  const moves = usePrefs().prefs.starred === 'mine' && movable;
  const headingId = `${prefix}-title`;
  const group = useRef<HTMLElement>(null);
  const moved: Moved = useRef(null);
  const onMove = (id: string) => {
    moved.current = () => [document.getElementById(idFor(id, 'up'))?.closest('li')].filter((row) => row != null);
  };
  const idFor = (id: string, way: 'up' | 'down') => `${prefix}-${way}-${id}`;
  const items: CommunityListItem[] = pinned.map((community, place) => {
    const linkId = `${prefix}-link-${community.id}`;
    return {
      id: community.id,
      href: communityPath(community),
      linkId,
      title: <BidiText text={communityLabel(community)} />,
      handle: community.handle,
      initial: community.initial,
      iconSrc: community.iconSrc,
      meta: <Handle prefix="!" handle={community.handle} />,
      action: (
        <span className="dir-pin__actions">
          {moves && (
            <MoveButtons
              community={community}
              place={place}
              total={pinned.length}
              next={next}
              idFor={idFor}
              onStatus={onStatus}
              onMove={onMove}
            />
          )}
          <PinToggle
            community={community}
            pinned
            next={next}
            describedBy={linkId}
            onStatus={onStatus}
            // The row leaves the group: focus its star in the list below, else the group's heading, else (the
            // group is gone with its last star) the directory's search field.
            onDone={() => {
              if (!stillAt(document.getElementById(linkId)?.closest('li'))) return;
              (
                document.getElementById(rowPinId(community.id)) ??
                document.getElementById(headingId) ??
                document.querySelector<HTMLElement>('.dir-search input')
              )?.focus();
            }}
          />
        </span>
      ),
    };
  });
  return (
    <section ref={group} className="dir-pinned" aria-labelledby={headingId}>
      <Text as="h2" variant="label" size="sm" id={headingId} tabIndex={-1}>
        {t('pins', 'pins.group.title')}
      </Text>
      <Reorder
        order={pinned.map(({ id }) => id).join(' ')}
        rows={() => group.current?.querySelectorAll('.pb-clist__item')}
        moved={moved}
        follow={(row) => stillAt(row)}
      >
        <CommunityList view={view} label={t('pins', 'pins.group.label')} items={items} />
      </Reorder>
    </section>
  );
}
