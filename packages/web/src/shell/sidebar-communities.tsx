import { avatarKey } from '@feddit-core/ui/components/avatar';
import { RowAvatar } from '@feddit-core/ui/components/row-avatar';
import { Sidebar } from '@feddit-core/ui/components/sidebar';
import { Text } from '@feddit-core/ui/components/text';
import { Reorder, type Moved } from '@feddit-core/ui/motion/reorder';
import { useRouter } from '@tanstack/react-router';
import { useId, useRef, useState } from 'react';
import { useTranslate } from '../i18n/use-translate.ts';
import type { SidebarCommunity } from './data.ts';
import { communityPath } from './paths.ts';
import { pinErrorKey, postPin, type PinFields } from './pin-post.ts';
import { PinActionForm, PinButton, usePinOrder } from './pin-toggle.tsx';
import { stillAt } from './still-at.ts';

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
  const router = useRouter();
  const anchor = useRef<HTMLLIElement>(null);
  const starId = (id: string) => `${prefix}-star-${id}`;
  const items = () => [...(anchor.current?.parentElement?.children ?? [])].filter((item) => item !== anchor.current);
  const { by, pinned, rest } = usePinOrder([...local, ...remote]);
  const rows = [...pinned, ...(signedIn ? rest.slice(0, Math.max(0, communityRows - pinned.length)) : rest)];

  const moved: Moved = useRef(null);
  // The communities whose star was pressed and is not drawn yet, for the press after and for the page.
  const onTheirWay = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  // What came of each press since nothing was on its way, each said once, a refusal too.
  const [said, setSaid] = useState<readonly string[]>([]);
  const turn = useRef<Promise<void>>(Promise.resolve());

  /**
   * One star's press. Every press counts, however quickly they come: each posts at once, and their answers are drawn in
   * turn, so every row glides and is said. Focus is left alone where the person has gone on to something else.
   */
  const run = async (fields: PinFields) => {
    const { community: id } = fields;
    const on = fields.intent === 'pin';
    const place = rows.findIndex(({ community }) => community.id === id);
    const waiting = onTheirWay.current;
    if (waiting.has(id)) return;
    if (waiting.size === 0) setSaid([]);
    waiting.add(id);
    setBusy(new Set(waiting));
    const posted = postPin(fields);
    const say = (message: string) => setSaid((before) => [...before, message]);
    const star = () => document.getElementById(starId(id));
    // A row that went past the rows shown has no star any more.
    const drawn = () => (star()?.getAttribute('aria-pressed') ?? String(on)) === String(on);
    const draw = async () => {
      try {
        const answer = await posted;
        if ('error' in answer) return say(t('pins', pinErrorKey(answer.error)));
        // The reload may bring those of the presses after this one with it.
        moved.current = () => [id, ...waiting].flatMap((each) => document.getElementById(starId(each))?.closest('li') ?? []);
        if (!drawn()) await router.invalidate();
        // The router draws the new order a moment later: a few frames at most.
        for (let frames = 0; frames < 30 && !drawn(); frames++) await new Promise((resolve) => requestAnimationFrame(resolve));
        say(t('pins', on ? 'pins.pinned' : 'pins.unpinned', { name: rows[place]?.label ?? '' }));
        if (!stillAt(star())) return;
        const links = items().flatMap((item) => item.querySelector<HTMLElement>('a[href]') ?? []);
        if (star()) star()?.focus({ preventScroll: true });
        // Focus goes to the row now in its place, else the last one.
        else links[Math.min(place, links.length - 1)]?.focus();
      } finally {
        waiting.delete(id);
        setBusy(new Set(waiting));
        if (waiting.size === 0) moved.current = null;
      }
    };
    turn.current = turn.current.then(draw, draw);
    await turn.current;
  };

  return (
    <>
      <Reorder
        order={rows.map(({ community }) => community.id).join(' ')}
        by={by}
        rows={items}
        moved={moved}
        // Pressed by keyboard, the star is where the reader is, so the page goes along with it; by a pointer they are still
        // looking at the rows around the press, perhaps to star another.
        follow={(row) => row.querySelector('.pb-star:focus-visible') !== null}
      >
        {rows.map(({ community, label }) => {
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
                  <PinActionForm fields={{ community: community.id, intent: on ? 'unpin' : 'pin' }} next={pathname} run={run}>
                    <PinButton pinned={on} name={label} busy={busy.has(community.id)} id={starId(community.id)} />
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
      {/* Out of the flow, so it takes no room in the list; each thing added to it is read out once. A live region
          rather than role="status": the sidebar is on every page, and a page's own status stays the only one. */}
      <li className="pb-sr" ref={anchor}>
        <Text aria-live="polite">
          {said.map((message, index) => (
            <Text key={index}>
              {index > 0 && ' '}
              {message}
            </Text>
          ))}
        </Text>
      </li>
    </>
  );
}
