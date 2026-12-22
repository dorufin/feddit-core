import type { ComponentType, ReactNode } from 'react';
import { CheckIcon, ChevronDown, type IconProps } from './icons.tsx';
import { Menu } from './menu.tsx';
import { Text } from './text.tsx';

/** One choice in a feed menu: its id, its name and, for the trigger and the list, its glyph. */
export interface MenuChoice<Id extends string> {
  id: Id;
  label: string;
  icon?: ComponentType<IconProps>;
}

export interface FeedMenuLabels {
  /** The list's name: "Sort", "View". */
  group: string;
  /** Read after the current choice, since Mux's Menu has no checked items yet: "current". */
  current: string;
  /** The trigger's name, with what is chosen: "Sort: Top, Week", "View: Compact". */
  trigger: string;
}

/** A choice's glyph, as its Menu.Item's `icon`. */
const glyph = ({ icon: Icon }: MenuChoice<string>) => Icon && <Icon />;

/**
 * A choice in the list, after its glyph: its name and, when it is the one in force, a tick and "current"
 * as the item's description (hidden). The description's element is always there: React Aria looks
 * for it only when the item mounts. Mux gap: Menu has no checked or radio items yet (m-collections).
 * The name is a plain span, so it takes the Mux item's own size; its Menu.Item carries the name as
 * aria-label, since a name from the item's content would take in the hidden "current" too.
 */
function Choice({ choice, current, labels }: { choice: MenuChoice<string>; current: boolean; labels: FeedMenuLabels }) {
  return (
    <span className="pb-feed-menu__choice">
      <span className="pb-feed-menu__choice-label">{choice.label}</span>
      <Text slot="description" className="pb-sr">
        {current ? labels.current : ''}
      </Text>
      {current && <CheckIcon className="pb-feed-menu__check" />}
    </span>
  );
}

/**
 * The trigger, a ghost Mux trigger at the bar's medium size: the glyph of the choice in force, its name
 * and a chevron, or with `iconOnly` the glyph alone (Mux draws it square). Disabled until the page has
 * hydrated: Mux's menus need scripts.
 */
function Trigger({
  icon: Icon,
  labels,
  disabled,
  iconOnly,
  children,
}: {
  icon?: ComponentType<IconProps> | undefined;
  labels: FeedMenuLabels;
  disabled?: boolean | undefined;
  iconOnly?: boolean | undefined;
  children?: ReactNode;
}) {
  if (iconOnly) {
    return (
      <Menu.Trigger iconOnly aria-label={labels.trigger} disabled={disabled}>
        {Icon ? <Icon /> : <ChevronDown />}
      </Menu.Trigger>
    );
  }
  return (
    <Menu.Trigger variant="ghost" aria-label={labels.trigger} disabled={disabled}>
      {Icon && <Icon />}
      {children}
      <ChevronDown />
    </Menu.Trigger>
  );
}

/** Which edge of its button a menu lines up with: its end, as in a bar's end, or its start. */
export type FeedMenuPlacement = 'bottom-start' | 'bottom-end';

/** The view's choices, as a section of the sort menu where the bar has no room for a View menu of its own. */
export interface ViewSection<View extends string> {
  title: string;
  views: readonly MenuChoice<View>[];
  view: View;
  onChange: (view: View) => void;
}

/** The periods of the one sort that takes them (Top): its item opens them as a submenu. */
export interface SortPeriods<Sort extends string, Period extends string> {
  sort: Sort;
  /** The submenu's name: "Top of". */
  group: string;
  choices: readonly MenuChoice<Period>[];
  current: Period;
}

export interface SortMenuProps<Sort extends string, Period extends string, View extends string = string> {
  sorts: readonly MenuChoice<Sort>[];
  sort: Sort;
  /** Left out, every sort is a plain choice. */
  periods?: SortPeriods<Sort, Period> | undefined;
  labels: FeedMenuLabels;
  /** A new sort, or the period sort with a period. */
  onChange: (sort: Sort, period?: Period) => void;
  disabled?: boolean;
  /** The view's choices after the sorts, in a section of their own. */
  viewSection?: ViewSection<View>;
  /** The trigger is the sort's glyph alone, where the bar has no room for its name. */
  iconOnly?: boolean;
  /** Default `bottom-end`. */
  placement?: FeedMenuPlacement | undefined;
  className?: string;
}

/**
 * A list's sort (Commons' header menu): Hot, New, Old, and Top with its periods, where it has them, in a
 * submenu. The trigger names the sort in force and, for Top, its period ("Top Week").
 */
export function SortMenu<Sort extends string, Period extends string, View extends string = string>({
  sorts,
  sort,
  periods,
  labels,
  onChange,
  disabled,
  viewSection,
  iconOnly,
  placement = 'bottom-end',
  className,
}: SortMenuProps<Sort, Period, View>) {
  const current = sorts.find((choice) => choice.id === sort);
  const currentPeriod = periods?.sort === sort ? periods.choices.find((choice) => choice.id === periods.current) : undefined;
  return (
    <Menu.Root className={className}>
      <Trigger icon={current?.icon} labels={labels} disabled={disabled} iconOnly={iconOnly}>
        {current?.label}
        {currentPeriod && ` ${currentPeriod.label}`}
      </Trigger>
      <Menu.Popup placement={placement}>
        <Menu.List aria-label={labels.group}>
          {sorts.map((choice) =>
            choice.id === periods?.sort ? (
              <Menu.Submenu key={choice.id}>
                <Menu.Item id={choice.id} icon={glyph(choice)} textValue={choice.label} aria-label={choice.label}>
                  <Choice choice={choice} current={choice.id === sort} labels={labels} />
                </Menu.Item>
                <Menu.Popup>
                  <Menu.List aria-label={periods.group}>
                    {periods.choices.map((option) => (
                      <Menu.Item
                        key={option.id}
                        id={`${choice.id}-${option.id}`}
                        textValue={option.label}
                        aria-label={option.label}
                        onAction={() => onChange(choice.id, option.id)}
                      >
                        <Choice choice={option} current={option.id === currentPeriod?.id} labels={labels} />
                      </Menu.Item>
                    ))}
                  </Menu.List>
                </Menu.Popup>
              </Menu.Submenu>
            ) : (
              <Menu.Item
                key={choice.id}
                id={choice.id}
                icon={glyph(choice)}
                textValue={choice.label}
                aria-label={choice.label}
                onAction={() => onChange(choice.id)}
              >
                <Choice choice={choice} current={choice.id === sort} labels={labels} />
              </Menu.Item>
            ),
          )}
          {viewSection && (
            <>
              <Menu.Separator />
              <Menu.Section title={viewSection.title}>
                {viewSection.views.map((choice) => (
                  <Menu.Item
                    key={choice.id}
                    id={`view-${choice.id}`}
                    icon={glyph(choice)}
                    textValue={choice.label}
                    aria-label={choice.label}
                    onAction={() => viewSection.onChange(choice.id)}
                  >
                    <Choice choice={choice} current={choice.id === viewSection.view} labels={labels} />
                  </Menu.Item>
                ))}
              </Menu.Section>
            </>
          )}
        </Menu.List>
      </Menu.Popup>
    </Menu.Root>
  );
}

export interface ViewMenuProps<View extends string> {
  views: readonly MenuChoice<View>[];
  view: View;
  labels: FeedMenuLabels;
  onChange: (view: View) => void;
  disabled?: boolean;
  /** Default `bottom-end`. */
  placement?: FeedMenuPlacement | undefined;
  className?: string;
}

/** A list's view (Card or Compact, List or Cards) as Commons' header menu: the trigger is the view's glyph alone. */
export function ViewMenu<View extends string>({
  views,
  view,
  labels,
  onChange,
  disabled,
  placement = 'bottom-end',
  className,
}: ViewMenuProps<View>) {
  const current = views.find((choice) => choice.id === view);
  return (
    <Menu.Root className={className}>
      <Trigger icon={current?.icon} labels={labels} disabled={disabled} iconOnly />
      <Menu.Popup placement={placement}>
        <Menu.List aria-label={labels.group}>
          {views.map((choice) => (
            <Menu.Item
              key={choice.id}
              id={choice.id}
              icon={glyph(choice)}
              textValue={choice.label}
              aria-label={choice.label}
              onAction={() => onChange(choice.id)}
            >
              <Choice choice={choice} current={choice.id === view} labels={labels} />
            </Menu.Item>
          ))}
        </Menu.List>
      </Menu.Popup>
    </Menu.Root>
  );
}
