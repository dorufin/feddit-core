import { avatarKey } from '@feddit-core/ui/components/avatar';
import { BidiText, Handle } from '@feddit-core/ui/components/handle';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { RowAvatar } from '@feddit-core/ui/components/row-avatar';
import { Text } from '@feddit-core/ui/components/text';
import { useId } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { CommunityStats, RulesPanel } from '../../c/-ui/details.tsx';
import type { CommunityPanel } from '../-types.ts';

/**
 * The chosen community, what its moderators ask first and its rules, as its own page draws them: in the rail beside
 * the form, and in the info button's panel where the rail gives way. `idPrefix` is for the second copy (RulesPanel).
 */
export function CommunityRules({
  panel,
  without,
  idPrefix,
}: {
  panel: CommunityPanel | null;
  /** Why there is no panel: none is chosen, it is on its way, or it did not arrive. */
  without: 'choose' | 'loading' | 'failed';
  idPrefix?: string;
}) {
  const { t } = useTranslate();
  const heading = useId();
  if (panel === null)
    return (
      <RailPanel>
        <Text as="p" size="sm" color="muted">
          {t('composer', `panel.${without}`)}
        </Text>
      </RailPanel>
    );
  return (
    <>
      <RailPanel labelledBy={heading}>
        <div className="cmp-who">
          <RowAvatar
            src={panel.picture}
            initial={panel.initial}
            colourKey={avatarKey('!', panel.handle)}
            size="lg"
            className="cmp-who__picture"
          />
          <Text as="h2" id={heading} variant="label" size="md">
            <BidiText text={panel.title} />
          </Text>
          <Text size="sm" color="muted">
            <Handle prefix="!" handle={panel.handle} />
          </Text>
        </div>
        {panel.about && (
          <Text as="p" size="sm">
            <BidiText text={panel.about} />
          </Text>
        )}
        <CommunityStats stats={panel.stats} />
      </RailPanel>
      {panel.warning && (
        <RailPanel title={t('composer', 'panel.warning')}>
          <Text as="p" size="sm">
            {panel.warning}
          </Text>
        </RailPanel>
      )}
      <RulesPanel rules={panel.rules} idPrefix={idPrefix} />
    </>
  );
}
