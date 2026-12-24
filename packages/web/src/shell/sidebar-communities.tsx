import { avatarKey } from '@feddit-core/ui/components/avatar';
import { RowAvatar } from '@feddit-core/ui/components/row-avatar';
import { Sidebar } from '@feddit-core/ui/components/sidebar';
import { Text } from '@feddit-core/ui/components/text';
import { Reorder, type Moved } from '@feddit-core/ui/motion/reorder';
import { useId, useRef, useState } from 'react';
import { useTranslate } from '../i18n/use-translate.ts';
import type { SidebarCommunity } from './data.ts';
import { communityPath } from './paths.ts';
import { pinErrorKey, usePinAction, type PinFields, type PinPlace } from './pin-post.ts';
import { PinActionForm, PinButton, usePinOrder } from './pin-toggle.tsx';

/** The Communities section's most rows while unstarred ones show; starred ones always show in full (Commons). */
export const communityRows = 50;

// A community's row draws its picture in Sidebar.NavItem's picture slot, which sizes it and centres it on the icons'
// line: the feed rows' small Mux Avatar (RowAvatar) over its initial (the label's first character, whole, as the shell's
// data has it from the server: data.ts), which shows while it has none or it fails. Folded into the rail the row keeps
// it and its tooltip. A pending follow rings it in dashes (pins.css), since Mux hides a row's badge in the rail.
export function communityPicture(initial: string, src: string | null, handle: string, pending = false) {
  return (
    <RowAvatar
      size="sm"
      src={src}
      initial={initial}
      colourKey={avatarKey('!', handle)}
      className={pending ? 'pb-nav__avatar pb-nav__avatar--pending' : 'pb-nav__avatar'}
    />
  );
}

/**
 * The rows of the sidebar's Communities section (Commons, notes/frame.md "Pinned communities"): the viewer's
 * starred communities in their order (pin-toggle.tsx usePinOrder), then the others A to Z, up to `communityRows` rows
 * in all (starred ones alone once there are that many; the directory and the finder reach the rest). A signed-out
 * visitor's local communities are all listed, A to Z. A pending follow says so in a badge and, folded, in its
 * picture's ring.
 *
 * Signed in, each row ends in its star, a form that works without scripts too (none shows in the folded rail). A
 * press moves the row to its place among the starred ones or back among the rest: it glides there, focus stays on
 * the star, and a polite status says what changed.
 */
export function SidebarCommunities({
  local,
  remote,
  pathname,
  signedIn,
}: {
  local: readonly SidebarCommunity[];
  remote: readonly SidebarCommunity[];
  pathname: string;
  signedIn: boolean;
}) {
  const { t } = useTranslate();
  const prefix = useId();
  const [status, setStatus] = useState('');
  const anchor = useRef<HTMLLIElement>(null);
  const starId = (id: string) => `${prefix}-star-${id}`;
  const items = () => [...(anchor.current?.parentElement?.children ?? [])].filter((item) => item !== anchor.current);

  const moved: Moved = useRef(null);
  // Pressed by keyboard, the star is where the reader is, so the page goes along with it; by a pointer they are still
  // looking at the rows around the press, perhaps to star another.
  const byKeyboard = useRef(false);
  // The community on its way: one press at a time, for the whole list.
  const [pressed, setPressed] = useState('');
  const action = usePinAction(({ community }) => {
    moved.current = () => [document.getElementById(starId(community))?.closest('li')].filter((row) => row != null);
  });
  const { by, pinned, rest } = usePinOrder([...local, ...remote]);
  const rows = [...pinned, ...(signedIn ? rest.slice(0, Math.max(0, communityRows - pinned.length)) : rest)];

  // One outcome per action: the last one's words go before it posts, so clearing a failure never says them again.
  const run = async (fields: PinFields, done?: (place: PinPlace | null) => void) => {
    if (action.busy) return;
    byKeyboard.current = document.activeElement?.matches(':focus-visible') ?? false;
    setPressed(fields.community);
    setStatus('');
    await action.run(fields, done);
  };
  // Once the router has the new order: focus the star, which its row's move took it from. A row that went past the rows
  // shown has none any more: focus goes to the row now in its place, else the last one.
  const settle = (id: string, message: string, on: boolean, place: number) => () => {
    setStatus(message);
    const focus = (frames: number) => {
      const star = document.getElementById(starId(id));
      // Not drawn yet: a few frames at most.
      if (star && star.getAttribute('aria-pressed') !== String(on) && frames > 0)
        return void requestAnimationFrame(() => focus(frames - 1));
      if (star) return star.focus({ preventScroll: true });
      const links = items().flatMap((item) => item.querySelector<HTMLElement>('a[href]') ?? []);
      links[Math.min(place, links.length - 1)]?.focus();
    };
    focus(30);
  };

  return (
    <>
      <Reorder
        order={rows.map(({ community }) => community.id).join(' ')}
        by={by}
        rows={items}
        moved={moved}
        follow={() => byKeyboard.current}
      >
        {rows.map(({ community, label }, place) => {
          const href = communityPath(community);
          const pending = community.followState === 'pending';
          const on = community.pinned === true;
          return (
            <Sidebar.NavItem
              key={community.id}
              href={href}
              picture={communityPicture(community.initial, community.iconSrc, community.handle, pending)}
              current={pathname === href}
              badge={pending ? t('pins', 'pins.pending') : undefined}
              action={
                signedIn && (
                  <PinActionForm
                    fields={{ community: community.id, intent: on ? 'unpin' : 'pin' }}
                    next={pathname}
                    run={run}
                    done={settle(community.id, t('pins', on ? 'pins.unpinned' : 'pins.pinned', { name: label }), !on, place)}
                  >
                    <PinButton pinned={on} name={label} busy={action.busy && pressed === community.id} id={starId(community.id)} />
                  </PinActionForm>
                )
              }
            >
              {/* An element with the text as its child, so Mux still reads the folded rail's tooltip from it. */}
              <bdi>{label}</bdi>
            </Sidebar.NavItem>
          );
        })}
      </Reorder>
      {/* Out of the flow, so it takes no room in the list; a change to it is read out once. A live region
          rather than role="status": the sidebar is on every page, and a page's own status stays the only one. */}
      <li className="pb-sr" ref={anchor}>
        <Text aria-live="polite" aria-atomic="true">
          {action.error ? t('pins', pinErrorKey(action.error)) : status}
        </Text>
      </li>
    </>
  );
}
