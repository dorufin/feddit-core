import { Link } from '@feddit-core/ui/components/link';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { useTranslate } from '../../../i18n/use-translate.ts';

/** Sign-up's 16+ gate, on the sign-up page and Finish your account alike: this browser cannot try again for 24 hours (server/auth.ts). */
export function UnderSixteen({ host }: { host: string }) {
  const { t } = useTranslate();
  return (
    <div className="auth-form">
      <Notice tone="warning" role="alert">
        {t('auth', 'under16.body', { host })}
      </Notice>
      <Text as="p" size="sm" color="muted">
        {t('auth', 'under16.retry')}
      </Text>
      <Text as="p">
        <Link href="/">{t('auth', 'under16.back', { host })}</Link>
      </Text>
    </div>
  );
}
