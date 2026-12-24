import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { actorName, BidiText } from '@feddit-core/ui/components/handle';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { translatePlural } from '../../i18n/translate.ts';
import { useTranslate } from '../../i18n/use-translate.ts';
import { postPath } from '../../shell/paths.ts';
import { rich } from '../modlog/-ui/rich.tsx';
import { AlsoList } from './also-list.tsx';
import type { Discussions } from './discussions.ts';

/** The button's list in the post's page (?also=1), under its actions: where the button leads without scripts. */
export function AlsoInPage({ id, found }: { id: string; found: Discussions }) {
  const { locale } = useTranslate();
  return (
    <div id="also" className="pb-panels">
      <RailPanel title={translatePlural(locale, 'posts', 'also.in', found.items.length - 1)}>
        <AlsoList id={id} found={found} />
      </RailPanel>
    </div>
  );
}

/** Under "No comments yet": "152 comments in Harbour Towns", the way to the busiest other discussion, if anyone said anything there. */
export function BusiestDiscussion({ id, found }: { id: string; found: Discussions }) {
  const { locale } = useTranslate();
  const busiest = found.items.find((item) => item.id !== id);
  if (!busiest?.comments) return null;
  return (
    <ButtonLink href={postPath(busiest.id)} variant="neutral" size="sm">
      <span>
        {rich(translatePlural(locale, 'posts', 'also.busiest', busiest.comments, { community: '{community}' }), {
          community: <BidiText text={actorName(busiest.community)} />,
        })}
      </span>
    </ButtonLink>
  );
}
