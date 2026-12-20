import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';

/** Wider than a phone: where TabColumn (ui/components/tab-column.css) shows the tabs beside the page. */
const besidePage = '(min-width: 860px)';

/**
 * /admin and /settings are the tab lists a phone opens on. On a wider screen the same tabs already sit beside every
 * page, so the list page moves on to the area's first tab (replacing the history entry). The server cannot know the
 * width, so this runs after hydration; with scripts off the list stays, and its links still work.
 */
export function useFirstTabOnWide(to: string) {
  const router = useRouter();
  useEffect(() => {
    if (matchMedia(besidePage).matches) void router.navigate({ to, replace: true });
  }, [router, to]);
}
