import { CircleAlertIcon, CircleCheckIcon } from '@feddit-core/ui/components/icons';
import { Text } from '@feddit-core/ui/components/text';
import type { ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';

/** What one of the page's forms said to its last post: it was saved, or nothing was. */
export type FormAnswer = 'saved' | 'failed' | null;

/** A short verdict in quiet text after an icon in its tone (Try a name, and a form's answer). */
export function Verdict({ good, children }: { good: boolean; children: ReactNode }) {
  return (
    <Text as="span" size="sm" color="muted" className="adm-try__answer">
      <span className="adm-try__icon" data-free={good ? '' : undefined}>
        {good ? <CircleCheckIcon /> : <CircleAlertIcon />}
      </span>
      {children}
    </Text>
  );
}

/** A form's answer beside its button, in place of the line that is there at rest. */
export function Answer({ answer, saved, rest }: { answer: FormAnswer; saved: string; rest?: string }) {
  const { t } = useTranslate();
  return (
    <div className="adm-said" role={answer === 'failed' ? 'alert' : 'status'}>
      {answer ? (
        <Verdict good={answer === 'saved'}>{answer === 'saved' ? saved : t('admin', 'settings.failed')}</Verdict>
      ) : (
        <Text as="p" size="sm" color="muted">
          {rest}
        </Text>
      )}
    </div>
  );
}
