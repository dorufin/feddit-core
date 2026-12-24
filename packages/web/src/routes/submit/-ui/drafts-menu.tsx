import { Button } from '@feddit-core/ui/components/button';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { Popover } from '@feddit-core/ui/components/popover';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useState } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { usePhone } from '../../../shell/rail-info.tsx';
import { DraftsList } from './drafts-list.tsx';
import { deleteDraft, listDrafts, type Draft } from './drafts.ts';

/** The person's drafts in this browser, read again each time the menu opens: another tab may have added one. */
export function DraftsMenu({
  actorId,
  disabled,
  onOpen,
  onDeleted,
}: {
  actorId: string;
  disabled: boolean;
  onOpen: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  const phone = usePhone();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const open = drafts !== null;
  const change = (next: boolean) => setDrafts(next ? listDrafts(actorId) : null);
  const name = t('composer', 'drafts');
  const trigger = (
    <Button variant="ghost" size="sm" className="cmp-scripted" disabled={!hydrated || disabled}>
      {name}
    </Button>
  );
  const list = open && (
    <DraftsList
      drafts={drafts}
      onOpen={(id) => {
        change(false);
        onOpen(id);
      }}
      onDelete={(id) => {
        deleteDraft(actorId, id);
        onDeleted(id);
        change(true);
      }}
    />
  );
  return phone ? (
    <Dialog presentation="sheet" title={name} trigger={trigger} open={open} onOpenChange={change}>
      {list}
    </Dialog>
  ) : (
    <Popover aria-label={name} trigger={trigger} placement="bottom-end" colorScheme="inherit" open={open} onOpenChange={change}>
      {list}
    </Popover>
  );
}
