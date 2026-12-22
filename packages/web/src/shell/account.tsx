import type { SessionView } from '@feddit-core/schema/session';
import { Avatar, avatarKey } from '@feddit-core/ui/components/avatar';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { LogInIcon, UserPlusIcon } from '@feddit-core/ui/components/icons';
import { Link } from '@feddit-core/ui/components/link';
import { Menu } from '@feddit-core/ui/components/menu';
import { Text } from '@feddit-core/ui/components/text';
import { schemes, toScheme } from '@feddit-core/ui/theme/root';
import { useRouter } from '@tanstack/react-router';
import { useTranslate } from '../i18n/use-translate.ts';
import { openInRouter } from './client-links.ts';
import { adminPath, adminPaths, settingsPath, userPath } from './paths.ts';
import { usePrefs } from './prefs.tsx';

const signOutAction = '/auth/sign-out';
/** The Appearance submenu's order (the settings tab shows System first). */
const menuSchemes = ['light', 'dark', 'system'] as const;
/** The account list at the foot of every page (AccountLinks), which the no-script Account link points at. */
const accountLinksId = 'pb-account-links';
/** The one sign-out form: in AccountLinks, submitted by its own button, the menu's Sign out or the phone drawer's. */
export const signOutFormId = 'pb-sign-out';

type Translate = ReturnType<typeof useTranslate>['t'];

/**
 * The account's pages, in the menu's order: Invites and Admin for admins only. `lists` for a phone's (the You page,
 * the drawer): Settings and Admin open on their lists of tabs, as a phone opens those areas; elsewhere on their
 * first tab, which shows the tabs beside it.
 */
export function accountPages(session: SessionView, t: Translate, { lists = false } = {}) {
  return [
    { id: 'profile', href: userPath({ handle: session.name }), label: t('shell', 'account.profile') },
    { id: 'settings', href: lists ? settingsPath : '/settings/account', label: t('shell', 'account.settings') },
    { id: 'security', href: '/settings/security', label: t('shell', 'account.security') },
    ...(session.siteRole === 'admin'
      ? [
          { id: 'invites', href: adminPaths.registration, label: t('shell', 'account.invites') },
          { id: 'admin', href: lists ? adminPath : adminPaths.settings, label: t('shell', 'account.admin') },
        ]
      : []),
  ];
}

/**
 * The avatar, named "Account: <name>" for assistive technology, as the menu's button and the no-script link
 * show it. `initial` is the server's (ShellData.initial).
 */
function AccountName({ name, handle, initial, label }: { name: string; handle: string; initial: string; label: string }) {
  return (
    <>
      <Avatar.Root size="sm" aria-hidden="true" colorKey={avatarKey('@', handle)}>
        <Avatar.Fallback>{initial}</Avatar.Fallback>
      </Avatar.Root>
      <Text className="pb-sr">
        {label}: {name}
      </Text>
    </>
  );
}

/** Sign in and Sign up, for a visitor: in the desktop header, two Mux buttons of one size, Sign up the primary. */
export function SignedOutActions() {
  const { t } = useTranslate();
  return (
    <nav className="pb-account" aria-label={t('shell', 'account.menu')}>
      <ButtonLink className="pb-sign-in" href="/auth/sign-in" variant="neutral">
        <LogInIcon />
        <Text className="pb-action__label">{t('shell', 'account.signIn')}</Text>
      </ButtonLink>
      <ButtonLink className="pb-cta" href="/auth/sign-up">
        <UserPlusIcon />
        <Text className="pb-action__label">{t('shell', 'account.signUp')}</Text>
      </ButtonLink>
    </nav>
  );
}

/**
 * The account menu of the desktop header (Commons): the viewer's avatar opens a Mux menu with their
 * pages, an Appearance submenu (Light, Dark or System, stored in the display cookie as the Account
 * settings tab stores it) and Sign out. Menu items are not links in Mux UI, so each page opens through the
 * router, and Sign out submits the real form in AccountLinks (posting to /auth/sign-out, which answers
 * with a redirect). The menu needs scripts: with none (`scripting: none`, shell.css) its button gives
 * way to a plain link, with the same look and name, to the account list at the foot of the page.
 */
export function Account({ session, initial }: { session: SessionView; initial: string }) {
  const { t } = useTranslate();
  const router = useRouter();
  const name = session.displayName ?? session.name;
  const label = t('shell', 'account.menu');
  const signOut = () => document.querySelector<HTMLFormElement>(`#${signOutFormId}`)?.requestSubmit();
  const { prefs, setPrefs } = usePrefs();
  const appearance = t('shell', 'theme.menu');
  return (
    <div className="pb-account">
      <Menu.Root>
        <Menu.Trigger iconOnly aria-label={`${label}: ${name}`} className="pb-account__trigger">
          <AccountName name={name} handle={session.name} initial={initial} label={label} />
        </Menu.Trigger>
        <Menu.Popup placement="bottom-end">
          <Menu.List aria-label={label}>
            {accountPages(session, t).map(({ id, href, label }) => (
              <Menu.Item key={id} id={id} onAction={() => openInRouter(router, href)}>
                {label}
              </Menu.Item>
            ))}
            <Menu.Submenu>
              <Menu.Item id="appearance">{appearance}</Menu.Item>
              <Menu.Popup>
                <Menu.List
                  aria-label={appearance}
                  selectionMode="single"
                  selectedIds={[toScheme(prefs.scheme)]}
                  onSelectionChange={([id]) => {
                    const scheme = schemes.find((choice) => choice === id);
                    if (scheme) setPrefs({ scheme });
                  }}
                >
                  {menuSchemes.map((choice) => (
                    <Menu.Item key={choice} id={choice}>
                      {t('shell', `theme.${choice}`)}
                    </Menu.Item>
                  ))}
                </Menu.List>
              </Menu.Popup>
            </Menu.Submenu>
            <Menu.Separator />
            <Menu.Item id="sign-out" onAction={signOut}>
              {t('shell', 'account.signOut')}
            </Menu.Item>
          </Menu.List>
        </Menu.Popup>
      </Menu.Root>
      <Link className="pb-account__trigger pb-account__no-script pb-link-quiet" href={`#${accountLinksId}`}>
        <AccountName name={name} handle={session.name} initial={initial} label={label} />
      </Link>
    </div>
  );
}

/**
 * The account's pages as ghost ButtonLinks and sign-out as a button, at the foot of every page for a
 * signed-in viewer. Shown only with scripts off (shell.css), where the account menu and the phone
 * drawer cannot open; otherwise it is not displayed, and its form is the one their Sign out submits.
 * Named apart from the You page's own Account list, which it sits under there.
 */
export function AccountLinks({ session }: { session: SessionView }) {
  const { t } = useTranslate();
  return (
    <nav id={accountLinksId} className="pb-account-links" aria-label={t('shell', 'account.links')}>
      {accountPages(session, t).map(({ id, href, label }) => (
        <ButtonLink key={id} href={href} variant="ghost" size="sm">
          {label}
        </ButtonLink>
      ))}
      {/* The form stays empty and hidden, as the menu's was: its button is outside it (the form
          attribute), so a page's own `form button[type=submit]` is still the page's only one. */}
      <form id={signOutFormId} method="post" action={signOutAction} hidden />
      <Button type="submit" form={signOutFormId} variant="neutral" size="sm">
        {t('shell', 'account.signOut')}
      </Button>
    </nav>
  );
}
