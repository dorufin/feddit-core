import type { LiveCustomPage } from '@feddit-core/core/custom-pages/read';
import { toScheme } from '@feddit-core/ui/theme/root';
import { useRouter } from '@tanstack/react-router';
import { openInRouter } from '../../shell/client-links.ts';
import { documentPath } from '../../shell/custom-page/document.ts';
import { SealedPage } from '../../shell/custom-page/sealed-page.tsx';
import { useRouteHydrated } from '../../shell/hydration.ts';
import { usePrefs } from '../../shell/prefs.tsx';
import { PageHeader } from '../../shell/view-header.tsx';

/** A custom page inside the site: its title in the bar, and its sealed document under it, as tall as what it holds. */
export function CustomPage({ page }: { page: LiveCustomPage }) {
  const router = useRouter();
  const { prefs } = usePrefs();
  useRouteHydrated();
  const chosen = toScheme(prefs.scheme);
  const scheme = chosen === 'system' ? null : chosen;
  return (
    <main className="cp-page">
      <PageHeader title={page.title} />
      <SealedPage
        key={page.id}
        source={{ src: documentPath(page.id, scheme) }}
        scheme={scheme}
        title={page.title}
        onPage={(href) => openInRouter(router, href)}
      />
    </main>
  );
}
