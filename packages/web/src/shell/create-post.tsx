import { HeaderNav } from '@feddit-core/ui/components/header-nav';
import { SquarePenIcon } from '@feddit-core/ui/components/icons';
import { Text } from '@feddit-core/ui/components/text';
import { useRouterState } from '@tanstack/react-router';
import { useTranslate } from '../i18n/use-translate.ts';
import { createPostHref, createPostPath } from './paths.ts';

/**
 * "Create post" in the desktop header (Commons): a header navigation link with its icon, current on the composer's
 * page. From a community's page the post starts in that community. In a narrow header its name gives way to its icon
 * (shell.css); a phone has the same link in its bottom bar (tab-bar.tsx).
 */
export function CreatePost() {
  const { t } = useTranslate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <HeaderNav.NavButton className="pb-create pb-top__link" href={createPostHref(pathname)} current={pathname.startsWith(createPostPath)}>
      <SquarePenIcon className="pb-top__icon" />
      <Text className="pb-top__label">{t('shell', 'create')}</Text>
    </HeaderNav.NavButton>
  );
}
