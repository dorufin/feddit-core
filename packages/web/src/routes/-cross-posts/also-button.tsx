import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { CommunityListSkeleton } from '@feddit-core/ui/components/community-list';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { LayersIcon } from '@feddit-core/ui/components/icons';
import { Popover } from '@feddit-core/ui/components/popover';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { translatePlural } from '../../i18n/translate.ts';
import { useTranslate } from '../../i18n/use-translate.ts';
import { postPath } from '../../shell/paths.ts';
import { usePhone } from '../../shell/rail-info.tsx';
import type { AlsoList } from './also-list.tsx';
import type { Discussions } from './discussions.ts';
import { loadCrossPosts } from './load.ts';

/** The post's page with the list open in it (post-page.tsx): where the button leads without scripts, or when the list does not load. */
const inPageHref = (id: string) => `${postPath(id)}?also=1#also`;

/** How long the pointer or the focus rests on the button before its list is asked for: a hover card's wait (Mux's). */
const restMs = 600;

/** Most rows the list's placeholder draws. */
const placeholderRows = 6;

/**
 * "Also in 3 communities", beside Share: the other discussions of the post's link, in a popover under the button on a
 * computer and in a sheet on a phone. `count` leaves out the post itself; without another there is no button. On the
 * post's page it says so in words (the number alone on a phone, as Share there is its icon); in a row (`row`) it is the
 * number. The list is fetched as the pointer or the focus rests on it, or at the press.
 */
export function AlsoButton({ id, count = 0, row }: { id: string; count: number | undefined; row?: 'neutral' | 'ghost' }) {
  const { locale } = useTranslate();
  const hydrated = useHydrated();
  const phone = usePhone();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<{ List: ComponentType<Parameters<typeof AlsoList>[0]>; found: Discussions } | null>(null);
  const asking = useRef<Promise<boolean>>(null);
  const opened = useRef(false);
  const shown = useRef(false);
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(resting.current);
      // Gone from the page: an answer that fails now leads nowhere.
      shown.current = false;
    },
    [],
  );
  if (count === 0) return null;

  const name = translatePlural(locale, 'posts', 'also.in', count);
  const number = new Intl.NumberFormat(locale).format(count);
  const look = { size: 'sm', variant: row ?? 'neutral', 'aria-label': name, className: row ? 'pb-post__action' : 'post-pill' } as const;
  const words = (
    <>
      <LayersIcon aria-hidden="true" />
      {row ? (
        <span>{number}</span>
      ) : (
        <>
          <span className="post-pill__label">{name}</span>
          <span className="post-pill__short">{number}</span>
        </>
      )}
    </>
  );
  // A link that crawlers need not follow: it is the post's page again.
  if (!hydrated)
    return (
      <ButtonLink {...look} href={inPageHref(id)} rel="nofollow">
        {words}
      </ButtonLink>
    );

  /** Asks for the list and the code that draws it, once for each opening; false when either does not come, which the next asking forgets. */
  const ask = () =>
    (asking.current ??= Promise.all([import('./also-list.tsx'), loadCrossPosts({ data: { id } })])
      .then(
        ([{ AlsoList: List }, { found }]) => {
          if (found) setList({ List, found });
          return found !== null;
        },
        () => false,
      )
      .then((there) => {
        if (!there) asking.current = null;
        return there;
      }));
  const rest = () => {
    clearTimeout(resting.current);
    resting.current = setTimeout(() => void ask(), restMs);
  };
  const leave = () => clearTimeout(resting.current);
  async function change(next: boolean) {
    leave();
    setOpen(next);
    shown.current = next;
    if (!next) return;
    // Again for a second opening: comments come in, and what the reader may see changes. The last answer shows meanwhile.
    if (list && opened.current) asking.current = null;
    opened.current = true;
    // What the pointer asked for may have failed on its own: the press asks once more.
    const there = (await ask()) || (await ask());
    // Still nothing to show: the post's page has the list. Never away from a list that is on screen.
    if (!there && !list && shown.current) window.location.assign(inPageHref(id));
  }
  const trigger = (
    <Button {...look} onPointerEnter={rest} onPointerLeave={leave} onFocus={rest} onBlur={leave}>
      {words}
    </Button>
  );
  // A choice shuts it, also the post one is on already.
  const body = list ? (
    <list.List id={id} found={list.found} onChoose={() => setOpen(false)} />
  ) : (
    <CommunityListSkeleton view="list" rows={Math.min(count + 1, placeholderRows)} />
  );
  return phone ? (
    <Dialog presentation="sheet" title={name} trigger={trigger} open={open} onOpenChange={(next) => void change(next)}>
      {body}
    </Dialog>
  ) : (
    <Popover
      aria-label={name}
      trigger={trigger}
      placement="bottom-start"
      colorScheme="inherit"
      open={open}
      onOpenChange={(next) => void change(next)}
    >
      <div className="pb-rail-info__body also-popover">
        <RailPanel title={name} titleSize="xs">
          {body}
        </RailPanel>
      </div>
    </Popover>
  );
}
