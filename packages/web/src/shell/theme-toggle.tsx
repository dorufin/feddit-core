import { ColorModeToggle } from '@feddit-core/ui/components/color-mode-toggle';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { toScheme } from '@feddit-core/ui/theme/root';
import { useSyncExternalStore } from 'react';
import { useTranslate } from '../i18n/use-translate.ts';
import { usePrefs } from './prefs.tsx';

const darkQuery = '(prefers-color-scheme: dark)';
const watchOsScheme = (onChange: () => void) => {
  const query = matchMedia(darkQuery);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** Whether the operating system asks for dark, kept current; false on the server and while hydrating. */
const useOsDark = () =>
  useSyncExternalStore(
    watchOsScheme,
    () => matchMedia(darkQuery).matches,
    () => false,
  );

/**
 * A visitor's light and dark switch, at the foot of the desktop sidebar, open or folded, and of the phone
 * drawer (shell.tsx), its icon at the nav icons' size (shell.css): Mux UI's sun and moon ColorModeToggle, controlled by the display
 * cookie (usePrefs), which stays the one source of the scheme. It shows the scheme in effect: for a
 * stored 'system', the operating system's, which the server cannot know, so the server and the
 * hydrating render show light and the browser settles it after. A press stores light or dark.
 * Mux UI also writes the shown mode to localStorage (`muxui-color-mode`) and to <html>, as the
 * cookie already did; nothing reads that key back. It needs scripts: without them it is hidden and
 * the stored scheme still renders (shell.css). A signed-in person chooses on the Account settings tab.
 */
export function ThemeToggle() {
  const { t } = useTranslate();
  const { prefs, setPrefs } = usePrefs();
  const scheme = toScheme(prefs.scheme);
  const osDark = useOsDark();
  const hydrated = useHydrated();
  const mode = scheme === 'system' ? (hydrated && osDark ? 'dark' : 'light') : scheme;
  return (
    <ColorModeToggle
      className="pb-theme"
      aria-label={t('shell', 'theme.toggle')}
      mode={mode}
      onModeChange={(next) => setPrefs({ scheme: next })}
    />
  );
}
