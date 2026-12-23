import { AlertDialog } from '@feddit-core/ui/components/alert-dialog';
import { Button } from '@feddit-core/ui/components/button';
import { useTranslate } from '../../../i18n/use-translate.ts';

export type Keeps = 'all' | 'words' | 'picture' | 'nothing';

/**
 * Asked when something written is closed or discarded. `keeps` says what a draft would keep of it: all of it, all but
 * the picture, nothing but a picture that no draft can keep, or nothing, in a browser that keeps no drafts.
 */
export function Leaving({
  keeps,
  onStay,
  onDiscard,
  onSave,
}: {
  keeps: Keeps;
  onStay: () => void;
  onDiscard: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslate();
  const lost = keeps === 'picture' || keeps === 'nothing';
  return (
    <AlertDialog.Root open onOpenChange={(next) => !next && onStay()}>
      <AlertDialog.Backdrop>
        <AlertDialog.Popup>
          <AlertDialog.Content>
            <AlertDialog.Title>{t('composer', lost ? 'leave.lost.title' : 'leave.title')}</AlertDialog.Title>
            <AlertDialog.Description>{t('composer', `leave.keeps.${keeps}`)}</AlertDialog.Description>
            <AlertDialog.Actions>
              <Button variant="danger-ghost" size="sm" onActivate={onDiscard}>
                {t('composer', 'actions.discard')}
              </Button>
              <Button variant={lost ? 'primary' : 'neutral'} size="sm" onActivate={onStay}>
                {t('composer', 'leave.stay')}
              </Button>
              {!lost && (
                <Button variant="primary" size="sm" onActivate={onSave}>
                  {t('composer', 'actions.draft')}
                </Button>
              )}
            </AlertDialog.Actions>
          </AlertDialog.Content>
        </AlertDialog.Popup>
      </AlertDialog.Backdrop>
    </AlertDialog.Root>
  );
}
