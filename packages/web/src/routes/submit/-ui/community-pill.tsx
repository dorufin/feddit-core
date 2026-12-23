import { avatarKey } from '@feddit-core/ui/components/avatar';
import { Button } from '@feddit-core/ui/components/button';
import { BidiText } from '@feddit-core/ui/components/handle';
import { ChevronDown } from '@feddit-core/ui/components/icons';
import { RowAvatar } from '@feddit-core/ui/components/row-avatar';
import { Text } from '@feddit-core/ui/components/text';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { lazy, Suspense, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { loadChooser } from '../-load.ts';
import type { ChooserLine, PickerCommunity } from '../-types.ts';

const loadList = () => import('./chooser.tsx');
const Chooser = lazy(loadList);

/** The chosen community as the pill shows it, whether the list, a draft or the community's own panel named it. */
export type Chosen = Pick<PickerCommunity, 'id' | 'handle' | 'name' | 'initial'> & { picture: string | null };

/**
 * The community a post goes to, as one pill that opens the list (chooser.tsx). The list's script, and the pictures and
 * descriptions in it, are asked for on the way to the press.
 */
export function CommunityPill({
  communities,
  truncated,
  chosen,
  disabled,
  error,
  onChoose,
  onBrowse,
  ref,
}: {
  communities: readonly PickerCommunity[];
  truncated: boolean;
  chosen: Chosen | null;
  disabled: boolean;
  error: ReactNode;
  onChoose: (community: Chosen) => void;
  onBrowse: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Record<string, ChooserLine> | null>(null);
  const asked = useRef(false);
  function ready() {
    void loadList();
    if (asked.current) return;
    asked.current = true;
    loadChooser({ data: chosen ? { chosen: chosen.id } : {} }).then(setLines, () => {
      // The names are enough to choose by; the next opening asks again.
      asked.current = false;
      setLines({});
    });
  }
  return (
    <div className="cmp__community cmp-scripted">
      <Button
        ref={ref}
        variant="neutral"
        size="sm"
        className="cmp__pill"
        aria-haspopup="dialog"
        aria-describedby={error ? id : undefined}
        disabled={!hydrated || disabled}
        onPointerEnter={ready}
        onFocus={ready}
        onActivate={() => {
          ready();
          setOpen(true);
        }}
      >
        {chosen && <RowAvatar src={chosen.picture} initial={chosen.initial} colourKey={avatarKey('!', chosen.handle)} />}
        {chosen ? (
          <span className="cmp__cut">
            <Text className="pb-sr">{t('composer', 'community.chosen')} </Text>
            <BidiText text={chosen.name} />
          </span>
        ) : (
          t('composer', 'community.choose')
        )}
        <ChevronDown />
      </Button>
      {error && (
        <Text as="p" size="sm" role="alert" id={id} className="cmp__wrong">
          {error}
        </Text>
      )}
      {open && (
        <Suspense fallback={null}>
          <Chooser
            communities={communities}
            truncated={truncated}
            lines={lines}
            onChoose={(community) => onChoose({ ...community, picture: lines?.[community.id]?.picture ?? null })}
            onBrowse={onBrowse}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
