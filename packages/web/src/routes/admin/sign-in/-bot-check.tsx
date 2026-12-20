import type { BotCheckAdminView } from '@feddit-core/core/identity/bot-check/config';
import { providers } from '@feddit-core/core/identity/bot-check/providers';
import { Badge } from '@feddit-core/ui/components/badge';
import { useTranslate } from '../../../i18n/use-translate.ts';
import type { GoogleState } from './-google.tsx';

// What the Sign-in tab and its Bot check page share: the check's state as one word (the same words as
// Google's), its badge, and the chosen provider's name.

/**
 * `broken`: saved on with keys that are incomplete or no longer unseal, or CAPTCHA_PROVIDER set with its
 * variables incomplete, so email sign-up is refused until it is fixed.
 */
export type BotCheckState = GoogleState;

export function botCheckState(view: BotCheckAdminView): BotCheckState {
  if (view.source === 'server') return 'server';
  if (view.incomplete.length > 0 || view.broken) return 'broken';
  if (!view.provider) return 'none';
  if (!view.enabled) return 'off';
  return view.active ? 'on' : 'broken';
}

/** The chosen provider's name, or null for none. */
export const providerName = (view: BotCheckAdminView) => (view.provider ? providers[view.provider].name : null);

const tones = { server: 'neutral', on: 'success', off: 'warning', none: 'neutral', broken: 'danger' } as const;

export function BotCheckBadge({ state }: { state: BotCheckState }) {
  const { t } = useTranslate();
  return <Badge tone={tones[state]}>{t('admin', `signin.state.${state}`)}</Badge>;
}
