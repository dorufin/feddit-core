import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { CommunityListSkeleton } from '@feddit-core/ui/components/community-list';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { LayersIcon } from '@feddit-core/ui/components/icons';
import { Popover } from '@feddit-core/ui/components/popover';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useRef, useState, type ComponentType, type MouseEvent } from 'react';
import { translatePlural } from '../../i18n/translate.ts';
import { useTranslate } from '../../i18n/use-translate.ts';
import { postPath } from '../../shell/paths.ts';
import { usePhone } from '../../shell/rail-info.tsx';
import type { AlsoList } from './also-list.tsx';
import type { Discussions } from './discussions.ts';
import { loadCrossPosts } from './load.ts';

/** The post's page with the list open in it (post-page.tsx): where the button leads without scripts, or when the list does not load. */
const inPageHref = (id: string) => `${postPath(id)}?also=1#also`;

/** Most rows the list's placeholder draws. */
const placeholderRows = 6;

/**
 * "Also in 3 communities", beside Share: the other discussions of the post's link, in a popover under the button on a
 * computer and in a sheet on a phone. `count` leaves out the post itself; without another there is no button. On the
 * post's page it says so in words (the number alone on a phone, as Share there is its icon); in a row (`row`) it is the
 * number. The list is fetched on the way to the press.
 */
export function AlsoButton({ id, count = 0, row }: { id: string; count: number | undefined; row?: 'neutral' | 'ghost' }) {
  const { locale } = useTranslate();
  const hydrated = useHydrated();
  const phone = usePhone();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<{ List: ComponentType<Parameters<typeof AlsoList>[0]>; found: Discussions } | null>(null);
  const asked = useRef(false);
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

  async function ready() {
    if (asked.current) return;
    asked.current = true;
    try {
      const [{ AlsoList: List }, { found }] = await Promise.all([import('./also-list.tsx'), loadCrossPosts({ data: { id } })]);
      if (!found) throw new Error('the post cannot be read');
      setList({ List, found });
    } catch {
      // The next press asks again.
      asked.current = false;
      return 'failed';
    }
  }
  const change = (next: boolean) => {
    setOpen(next);
    if (next) void ready().then((failed) => failed && window.location.assign(inPageHref(id)));
    // Asked again the next time: comments come in, and what the reader may see changes.
    else if (list) asked.current = false;
  };
  const trigger = (
    <Button {...look} onPointerEnter={() => void ready()} onFocus={() => void ready()}>
      {words}
    </Button>
  );
  const body = (
    // A choice shuts it, also the post one is on already; a new tab leaves it open.
    <div
      onClick={(event: MouseEvent) => {
        const plain = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
        if (plain && event.target instanceof Element && event.target.closest('a')) setOpen(false);
      }}
    >
      {list ? <list.List id={id} found={list.found} /> : <CommunityListSkeleton view="list" rows={Math.min(count + 1, placeholderRows)} />}
    </div>
  );
  return phone ? (
    <Dialog presentation="sheet" title={name} trigger={trigger} open={open} onOpenChange={change}>
      {body}
    </Dialog>
  ) : (
    <Popover aria-label={name} trigger={trigger} placement="bottom-start" colorScheme="inherit" open={open} onOpenChange={change}>
      <div className="pb-rail-info__body also-popover">
        <RailPanel title={name}>{body}</RailPanel>
      </div>
    </Popover>
  );
}
