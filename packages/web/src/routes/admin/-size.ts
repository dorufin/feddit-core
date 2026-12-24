import { useTranslate } from '../../i18n/use-translate.ts';

/** A size as the hint says it: bytes under 1 KB, else KB to one decimal. */
export function useSize() {
  const { t, locale } = useTranslate();
  return (bytes: number) =>
    bytes < 1024
      ? t('admin', 'customCode.size.bytes', { count: String(bytes) })
      : t('admin', 'customCode.size.kb', { count: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1024) });
}
