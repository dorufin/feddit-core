import { periods, type Period, type Sort } from '@feddit-core/core/feeds/input';
import { SortMenu, type FeedMenuPlacement, type SortMenuProps } from '@feddit-core/ui/components/feed-menus';
import { FlameIcon, SortNewIcon, SortOldIcon, SortTopIcon, type IconProps } from '@feddit-core/ui/components/icons';
import { LinkTabs } from '@feddit-core/ui/components/link-tabs';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useRouter } from '@tanstack/react-router';
import type { ComponentType } from 'react';
import { useTranslate } from '../i18n/use-translate.ts';
import { openInRouter } from './client-links.ts';
import { ViewSwitch } from './view-switch.tsx';

const icons: Record<Sort, ComponentType<IconProps>> = { hot: FlameIcon, new: SortNewIcon, old: SortOldIcon, top: SortTopIcon };

/** How a list of posts is sorted: the sorts it has, the one shown or loading, and where each leads. */
export interface ListSort<S extends Sort> {
  sorts: readonly S[];
  sort: S;
  /** Top's period, on a list whose Top has periods (a profile's has none). */
  period?: Period;
  /** The first page of the list with this sort and, for Top, this period. */
  href: (sort: S, period?: Period) => string;
}

/** What a SortMenu draws for `list`. The sort (and period) already chosen changes nothing; another opens its first page. */
export function useSortMenu<S extends Sort>({ sorts, sort, period, href }: ListSort<S>): SortMenuProps<S, Period> {
  const { t } = useTranslate();
  const router = useRouter();
  const hydrated = useHydrated();
  const top = sorts.find((id) => id === 'top');
  return {
    sorts: sorts.map((id) => ({ id, label: t('feeds', `sort.${id}`), icon: icons[id] })),
    sort,
    periods:
      period && top
        ? {
            sort: top,
            group: t('feeds', 'period.group'),
            choices: periods.map((id) => ({ id, label: t('feeds', `period.${id}`) })),
            current: period,
          }
        : undefined,
    labels: {
      group: t('feeds', 'sort.group'),
      current: t('feeds', 'menu.current'),
      trigger:
        period && sort === 'top'
          ? t('feeds', 'header.sortTop', { period: t('feeds', `period.${period}`) })
          : t('feeds', 'header.sort', { sort: t('feeds', `sort.${sort}`) }),
    },
    onChange: (next, nextPeriod = period) => {
      if (next !== sort || (next === 'top' && nextPeriod !== period)) openInRouter(router, href(next, nextPeriod));
    },
    disabled: !hydrated,
  };
}

/** The Sort menu in a bar: the button names the sort where there is room, and is its glyph alone on a phone (shell.css). */
export function SortSwitch<S extends Sort>({
  list,
  placement,
  className,
}: {
  list: ListSort<S>;
  placement?: FeedMenuPlacement | undefined;
  className?: string;
}) {
  const menu = { ...useSortMenu(list), placement };
  const classes = ['pb-sort', className].filter(Boolean).join(' ');
  return (
    <>
      <SortMenu {...menu} className={`${classes} pb-sort--named`} />
      <SortMenu {...menu} iconOnly className={`${classes} pb-sort--glyph`} />
    </>
  );
}

/**
 * The same choices as plain links, for a reader without scripts only (shell.css): the sorts and, under Top, its
 * periods. With `shown` (a feed's own address, its page and depth kept), the ones already chosen lead there, so
 * following one changes nothing and adds no history entry.
 */
export function SortLinks<S extends Sort>({
  list: { sorts, sort, period, href },
  shown,
  className,
}: {
  list: ListSort<S>;
  shown?: string;
  className?: string;
}) {
  const { t } = useTranslate();
  return (
    <div className={['pb-sort-links', className].filter(Boolean).join(' ')}>
      <LinkTabs
        aria-label={t('feeds', 'sort.group')}
        variant="segment"
        size="sm"
        items={sorts.map((id) => ({
          to: (id === sort && shown) || href(id, period),
          label: t('feeds', `sort.${id}`),
          active: id === sort,
        }))}
      />
      {period && sort === 'top' && (
        <LinkTabs
          aria-label={t('feeds', 'period.group')}
          variant="segment"
          size="sm"
          items={periods.map((id) => ({
            to: (id === period && shown) || href(sort, id),
            label: t('feeds', `period.${id}`),
            active: id === period,
          }))}
        />
      )}
    </div>
  );
}

/**
 * Sort, then View, over a community's posts (at the toolbar's start) or a person's (at the end of their tabs): the feed
 * bar's own menus, two buttons at every width. Without scripts the sort is links, and the page lists in the view last chosen.
 */
export function ListMenus<S extends Sort>({ list, placement }: { list: ListSort<S>; placement?: FeedMenuPlacement }) {
  return (
    <>
      <SortLinks list={list} />
      <span className="pb-list-menus">
        <SortSwitch list={list} placement={placement} />
        <ViewSwitch placement={placement} />
      </span>
    </>
  );
}
