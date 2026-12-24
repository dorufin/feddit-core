import type { ComponentType, ReactNode } from 'react';
import { ChevronDown, type IconProps } from './icons.tsx';
import { Menu } from './menu.tsx';

/** One choice in a feed menu: its id, its name and, for the trigger and the list, its glyph. */
export interface MenuChoice<Id extends string> {
  id: Id;
  label: string;
  icon?: ComponentType<IconProps>;
}

export interface FeedMenuLabels {
  /** The list's name: "Sort", "View". */
  group: string;
  /** The trigger's name, with what is chosen: "Sort: Top, Week", "View: Compact". */
  trigger: string;
}

/** A choice as an item of a checkable list: Mux draws the tick before its glyph and says which is checked. */
const item = ({ id, icon: Icon, label }: MenuChoice<string>) => (
  <Menu.Item key={id} id={id} icon={Icon && <Icon />}>
    {label}
  </Menu.Item>
);

/** Passes on the choice whose id a checkable list reports. Mux reports none when the one in force is pressed. */
const pick =
  <Id extends string>(choices: readonly MenuChoice<Id>[], onChange: (id: Id) => void) =>
  ([id]: string[]) => {
    const choice = choices.find((option) => option.id === id);
    if (choice) onChange(choice.id);
  };

/**
 * Mux gap: Menu.Section has no selection of its own in its types, though it hands these to React Aria, whose
 * sections do; the arrow keys do not cross from one Menu.List to another, so two lists in one menu would leave
 * the second out of a keyboard's reach. This only draws and says which view is checked: the list reports a press.
 */
const checked = (id: string) => ({ selectionMode: 'single', selectedKeys: [id], disallowEmptySelection: true });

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
    <Menu.Trigger variant="ghost" aria-label={labels.trigger} disabled={disabled} icon={Icon && <Icon />} trailingIcon={<ChevronDown />}>
      {children}
    </Menu.Trigger>
  );
}

/** Which edge of its button a menu lines up with: its end, as in a bar's end, or its start. */
export type FeedMenuPlacement = 'bottom-start' | 'bottom-end';

/** The view's choices, as a section of the sort menu where the bar has no room for a View menu of its own. No view shares an id with a sort. */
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
  // The one list holds both groups, so it reports a view too, also the one in force: that changes nothing.
  const choose = (ids: string[]) => {
    pick(sorts, onChange)(ids);
    if (viewSection && ids[0] !== viewSection.view) pick(viewSection.views, viewSection.onChange)(ids);
  };
  return (
    <Menu.Root className={className}>
      <Trigger icon={current?.icon} labels={labels} disabled={disabled} iconOnly={iconOnly}>
        {current?.label}
        {currentPeriod && ` ${currentPeriod.label}`}
      </Trigger>
      <Menu.Popup placement={placement}>
        <Menu.List
          aria-label={labels.group}
          selectionMode="single"
          // Mux does not tick an item that opens a submenu: Top's tick is on its period.
          selectedIds={periods?.sort === sort ? [] : [sort]}
          onSelectionChange={choose}
        >
          {sorts.map((choice) =>
            choice.id === periods?.sort ? (
              <Menu.Submenu key={choice.id}>
                {item(choice)}
                <Menu.Popup>
                  <Menu.List
                    aria-label={periods.group}
                    selectionMode="single"
                    selectedIds={currentPeriod ? [currentPeriod.id] : []}
                    onSelectionChange={pick(periods.choices, (period) => onChange(choice.id, period))}
                  >
                    {periods.choices.map(item)}
                  </Menu.List>
                </Menu.Popup>
              </Menu.Submenu>
            ) : (
              item(choice)
            ),
          )}
          {viewSection && (
            <>
              <Menu.Separator />
              <Menu.Section title={viewSection.title} {...checked(viewSection.view)}>
                {viewSection.views.map(item)}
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
        <Menu.List aria-label={labels.group} selectionMode="single" selectedIds={[view]} onSelectionChange={pick(views, onChange)}>
          {views.map(item)}
        </Menu.List>
      </Menu.Popup>
    </Menu.Root>
  );
}
