import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { translatePlural } from '../../i18n/translate.ts';
import { useTranslate } from '../../i18n/use-translate.ts';
import { AlsoList } from './also-list.tsx';
import type { Discussions } from './discussions.ts';

/** The button's list in the post's page (?also=1), under its actions: where the button leads without scripts. */
export function AlsoInPage({ id, found }: { id: string; found: Discussions }) {
  const { locale } = useTranslate();
  return (
    <div id="also" className="pb-panels">
      <RailPanel title={translatePlural(locale, 'posts', 'also.in', found.items.length - 1)} titleSize="xs">
        <AlsoList id={id} found={found} />
      </RailPanel>
    </div>
  );
}
