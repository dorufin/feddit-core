import { TabColumn } from '@feddit-core/ui/components/tab-column';
import { Text } from '@feddit-core/ui/components/text';
import { useLocation } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { settingsPath } from '../../../shell/paths.ts';
import { PageHeader } from '../../../shell/view-header.tsx';

/**
 * The settings pages' frame, which the /settings layout route draws around each of them (settings/route.tsx), so it
 * stays mounted from one page to the next: in the Commons frame's centre column, the page's name in the frame's bar,
 * then Account, Security, Blocks, API tokens (`tokensTab`, while the site's API is on or the account has tokens) and
 * Invites for admins, as tabs that are real links (so they work before hydration) in a column beside the page's
 * sections (TabColumn, as the admin pages have theirs). On a phone the tabs give way to a link up to /settings, which
 * lists them (`list`, with no page beside them). `busy` while a page's loading host stands in for it (../-pending.tsx).
 */
export function SettingsFrame({
  admin,
  tokensTab,
  title,
  busy,
  list = false,
  children,
}: {
  admin: boolean;
  tokensTab: boolean;
  title: string;
  busy?: boolean;
  list?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslate();
  const { pathname } = useLocation();
  const here = pathname.replace(/\/+$/, '');
  const item = (to: string, label: string) => ({ to, label, active: here === to });
  const items = [
    item('/settings/account', t('settings', 'nav.account')),
    item('/settings/security', t('settings', 'nav.security')),
    item('/settings/blocks', t('settings', 'nav.blocks')),
    // Its New token page is under it too.
    ...(tokensTab ? [{ ...item('/settings/api-tokens', t('tokens', 'nav')), active: here.startsWith('/settings/api-tokens') }] : []),
    ...(admin ? [item('/admin/registration', t('settings', 'nav.invites'))] : []),
  ];
  // A phone's link up: from a tab to the Settings list, from a page under a tab (New token) to that tab.
  const current = items.find((tab) => tab.active);
  const up =
    current && current.to !== here ? { href: current.to, name: current.label } : { href: settingsPath, name: t('settings', 'nav.label') };
  return (
    <main className="pb-page settings settings__page" aria-busy={busy || undefined}>
      <PageHeader title={title} up={list ? undefined : up} />
      <TabColumn aria-label={t('settings', 'nav.label')} items={items} list={list} bodyClassName="settings__main">
        {children}
      </TabColumn>
    </main>
  );
}

/** One settings section, flat on the page and named by its heading; a rule sets it off from the one before. */
export function SettingsSection({
  id,
  title,
  className,
  children,
}: {
  id: string;
  title: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} id={id} className={['settings__section', className].filter(Boolean).join(' ')}>
      <Text as="h2" variant="title" size="sm" id={`${id}-title`}>
        {title}
      </Text>
      <div className="settings__body">{children}</div>
    </section>
  );
}
