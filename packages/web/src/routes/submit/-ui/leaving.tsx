import { AlertDialog } from '@feddit-core/ui/components/alert-dialog';
import { Button } from '@feddit-core/ui/components/button';
import { useTranslate } from '../../../i18n/use-translate.ts';

/**
 * Asked when something written is closed or discarded. `keeps` says what a draft would keep of it: all of it, all but
 * the picture, or nothing, in a browser that keeps no drafts.
 */
export function Leaving({
  keeps,
  onStay,
  onDiscard,
  onSave,
}: {
  keeps: 'all' | 'words' | 'nothing';
  onStay: () => void;
  onDiscard: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslate();
  return (
    <AlertDialog.Root open onOpenChange={(next) => !next && onStay()}>
      <AlertDialog.Backdrop>
        <AlertDialog.Popup>
          <AlertDialog.Content>
            <AlertDialog.Title>{t('composer', keeps === 'nothing' ? 'leave.lost.title' : 'leave.title')}</AlertDialog.Title>
            <AlertDialog.Description>{t('composer', `leave.keeps.${keeps}`)}</AlertDialog.Description>
            <AlertDialog.Actions>
              <Button variant="danger-ghost" size="sm" onActivate={onDiscard}>
                {t('composer', 'actions.discard')}
              </Button>
              <Button variant={keeps === 'nothing' ? 'primary' : 'neutral'} size="sm" onActivate={onStay}>
                {t('composer', 'leave.stay')}
              </Button>
              {keeps !== 'nothing' && (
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
