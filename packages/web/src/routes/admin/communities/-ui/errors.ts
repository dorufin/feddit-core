import type { useTranslate } from '../../../../i18n/use-translate.ts';
import { removalErrorKey } from '../../../c/-errors.ts';

const own = [
  'home.list_empty',
  'home.list_too_long',
  'home.not_on_home',
  'name.invalid',
  'name.taken',
  'site_account.missing',
  'instance.blocked',
] as const;
type Own = (typeof own)[number];
const isOwn = (reason: string): reason is Own => (own as readonly string[]).includes(reason);

/** A refusal in words: this tab's own, else the community page's for the same acts (its admin codes, already removed, not found). */
export const refusal = (t: ReturnType<typeof useTranslate>['t'], reason: string): string =>
  isOwn(reason) ? t('home', `error.${reason}`) : t('communities', removalErrorKey(reason));

/** The field of Add communities a refusal is about; undefined for one about neither. */
export const refusedField = (reason: string | undefined): 'addresses' | 'account' | undefined =>
  reason?.startsWith('home.list_') ? 'addresses' : reason?.startsWith('name.') ? 'account' : undefined;
