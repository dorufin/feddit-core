import type { MouseEvent, ReactNode } from 'react';
import { avatarKey } from './avatar.tsx';
import { Card } from './card.tsx';
import { Link } from './link.tsx';
import { RowAvatar } from './row-avatar.tsx';
import { Text } from './text.tsx';
import { SkelCircle, SkelLine, SkelPill, type Width } from '../skeleton/shape.tsx';

/** How the directory lists communities: rows (the default) or a grid of cards. */
export type CommunityView = 'list' | 'cards';
export const communityViews = ['list', 'cards'] as const satisfies readonly CommunityView[];
export const isCommunityView = (value: unknown): value is CommunityView => communityViews.some((view) => view === value);

export interface CommunityListItem {
  id: string;
  href: string;
  /** The community's name as people read it (its title, else its name). */
  title: ReactNode;
  /** The full handle, and what else fits on the line under the title (members). */
  meta: ReactNode;
  /** `name`, or `name@host` for one on another server: its icon's colour follows it. */
  handle: string;
  /** The letter an icon without a picture shows. */
  initial: string;
  /** Where its picture loads from (this instance or the signed media proxy), null or absent for none. */
  iconSrc?: string | null;
  /** Beside the title: NSFW and the like. */
  badges?: ReactNode;
  /** A line about the community: in a row under the meta, in a card clamped to three lines. */
  about?: ReactNode;
  /** Small print under it (where a copy comes from). */
  note?: ReactNode;
  /** Runs as the identity link is pressed, before it leads on: for a list that stands in something to shut. */
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** The identity link's id, which the row's action names as its description. */
  linkId?: string;
  /** At the row's end, or a card's foot: Join. */
  action?: ReactNode;
}

/** One link for the community: its icon, its title, and the handle line. The whole block is the target. */
function Identity({ item, size }: { item: CommunityListItem; size: 'xs' | undefined }) {
  return (
    <Link href={item.href} id={item.linkId} onClick={item.onClick} className="pb-clist__link pb-link-quiet">
      <RowAvatar
        size="md"
        className="pb-clist__icon"
        src={item.iconSrc ?? null}
        initial={item.initial}
        colourKey={avatarKey('!', item.handle)}
      />
      <span className="pb-clist__text">
        <Text variant="label" size={size ?? 'md'} className="pb-clist__title">
          {item.title}
        </Text>
        <Text size={size ?? 'sm'} color="muted" className="pb-clist__meta">
          {item.meta}
        </Text>
      </span>
    </Link>
  );
}

/**
 * The directory's communities (Commons, the mock's DirRow and DirCard): a list of rows, each the
 * community's identity link and its action at the end, or a grid of Mux Cards (outlined) holding the
 * same link, the community's line clamped to three lines and the action at the foot. Both are one
 * `ul` named by `label`; the Tab order is the reading order either way: each link, then its action.
 */
export function CommunityList({
  view,
  label,
  items,
  size,
}: {
  view: CommunityView;
  label: string;
  items: readonly CommunityListItem[];
  /** `xs` sets each name and the line under it at Mux's smallest size, for a list in a popover. The icon keeps its size. */
  size?: 'xs';
}) {
  return (
    <ul className="pb-clist" data-view={view} aria-label={label}>
      {items.map((item) =>
        view === 'cards' ? (
          <li key={item.id} className="pb-clist__item">
            <Card.Root variant="outlined" padding="sm" className="pb-clist__card">
              <div className="pb-clist__head">
                <Identity item={item} size={size} />
                {item.badges && <span className="pb-clist__badges">{item.badges}</span>}
              </div>
              {item.about && (
                <Text as="p" size="sm" className="pb-clist__about">
                  {item.about}
                </Text>
              )}
              {item.note && (
                <Text as="p" size="xs" color="muted">
                  {item.note}
                </Text>
              )}
              {item.action && <div className="pb-clist__foot">{item.action}</div>}
            </Card.Root>
          </li>
        ) : (
          <li key={item.id} className="pb-clist__item pb-clist__row">
            <div className="pb-clist__main">
              <div className="pb-clist__head">
                <Identity item={item} size={size} />
                {item.badges && <span className="pb-clist__badges">{item.badges}</span>}
              </div>
              {item.about && (
                <Text as="p" size="sm" className="pb-clist__line">
                  {item.about}
                </Text>
              )}
              {item.note && (
                <Text as="p" size="xs" color="muted" className="pb-clist__line">
                  {item.note}
                </Text>
              )}
            </div>
            {item.action && <div className="pb-clist__end">{item.action}</div>}
          </li>
        ),
      )}
    </ul>
  );
}

const titleWidths: readonly Width[] = [50, 40, 60, 30, 50, 40];

/**
 * The directory while it loads, in the view chosen: rows or cards in the list's own classes, so the
 * communities replace them in place. The shapes are hidden; `label` is the one status. A list known to be shorter gives
 * its `rows`, which have nothing at their end.
 */
export function CommunityListSkeleton({ view, label, rows }: { view: CommunityView; label?: string; rows?: number }) {
  return (
    <div className="pb-skeleton" data-skeleton="">
      {label && (
        <Text role="status" className="pb-sr">
          {label}
        </Text>
      )}
      <ul aria-hidden="true" className="pb-skeleton__shapes pb-clist" data-view={view}>
        {titleWidths.slice(0, rows).map((width, index) => (
          <li key={index} className={view === 'cards' ? 'pb-clist__item' : 'pb-clist__item pb-clist__row'}>
            <div className={view === 'cards' ? 'pb-clist__card pb-clist__card--skeleton' : 'pb-clist__main'}>
              <div className="pb-clist__link">
                <SkelCircle />
                <span className="pb-clist__text">
                  <SkelLine kind="label" width={width} />
                  <SkelLine kind="meta" width={70} />
                </span>
              </div>
              {view === 'cards' && <SkelLine kind="meta" width={90} />}
              {view === 'cards' && <SkelPill size="sm" />}
            </div>
            {view === 'list' && rows === undefined && <SkelPill size="sm" />}
          </li>
        ))}
      </ul>
    </div>
  );
}
