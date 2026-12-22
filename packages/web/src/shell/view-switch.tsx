import { ViewMenu, type FeedMenuPlacement, type MenuChoice } from '@feddit-core/ui/components/feed-menus';
import { ViewCardIcon, ViewCompactIcon, type IconProps } from '@feddit-core/ui/components/icons';
import type { Density } from '@feddit-core/ui/components/post-row';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import type { ComponentType } from 'react';
import { useTranslate } from '../i18n/use-translate.ts';
import { useDensityLabels } from './labels.ts';
import { usePrefs } from './prefs.tsx';

export const densities = ['card', 'compact'] as const satisfies readonly Density[];

const icons: Record<Density, ComponentType<IconProps>> = { card: ViewCardIcon, compact: ViewCompactIcon };

/** The viewer's Card or Compact preference as a menu's choices: what ViewSwitch draws, and the views a feed's narrow Sort menu holds. */
export function useViewChoices() {
  const { prefs, setPrefs } = usePrefs();
  const labels = useDensityLabels();
  return {
    title: labels.group,
    views: densities.map((id): MenuChoice<Density> => ({ id, label: labels[id], icon: icons[id] })),
    view: prefs.density,
    /** The chosen view's name: "Card". */
    name: labels[prefs.density],
    onChange: (density: Density) => setPrefs({ density }),
  };
}

/**
 * A view switch: the view in force as an icon button that opens the View menu. It needs scripts: disabled until the
 * page has hydrated, and gone without them (shell.css).
 */
export function ViewPicker<View extends string>({
  title,
  views,
  view,
  onChange,
  placement,
  className,
}: {
  /** The menu's name: "View". */
  title: string;
  views: readonly MenuChoice<View>[];
  view: View;
  onChange: (view: View) => void;
  placement?: FeedMenuPlacement | undefined;
  className?: string | undefined;
}) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  const name = views.find(({ id }) => id === view)?.label ?? '';
  return (
    <ViewMenu
      views={views}
      view={view}
      labels={{ group: title, current: t('feeds', 'menu.current'), trigger: t('feeds', 'header.view', { view: name }) }}
      onChange={onChange}
      disabled={!hydrated}
      placement={placement}
      className={['pb-view-switch', className].filter(Boolean).join(' ')}
    />
  );
}

/** The one Card / Compact switch, on every page that lists posts. It reads and stores the preference itself (prefs.tsx). */
export function ViewSwitch({ placement, className }: { placement?: FeedMenuPlacement | undefined; className?: string }) {
  const { name: _name, ...choices } = useViewChoices();
  return <ViewPicker {...choices} placement={placement} className={className} />;
}
