import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { EmptyState } from '@feddit-core/ui/components/empty-state';
import { actorName, BidiText } from '@feddit-core/ui/components/handle';
import { translatePlural } from '../../i18n/translate.ts';
import { useTranslate } from '../../i18n/use-translate.ts';
import { postPath } from '../../shell/paths.ts';
import { rich } from '../modlog/-ui/rich.tsx';
import type { Discussions } from './discussions.ts';

/**
 * "No comments yet", and when the post's link is discussed elsewhere (`elsewhere`) where the most is said: "152 comments in
 * Harbour Towns.", with the way there.
 */
export function NoComments({ level, elsewhere }: { level: 2 | 3; elsewhere: { id: string; found: Discussions } | undefined }) {
  const { t, locale } = useTranslate();
  const busiest = elsewhere?.found.items.find((item) => item.id !== elsewhere.id);
  if (!busiest?.comments) return <EmptyState level={level} title={t('comments', 'empty')} />;
  return (
    <EmptyState
      level={level}
      title={t('comments', 'empty')}
      className="also-busiest"
      action={
        <ButtonLink href={postPath(busiest.id)} variant="neutral" size="sm">
          {t('composer', 'already.open')}
        </ButtonLink>
      }
    >
      {rich(translatePlural(locale, 'posts', 'also.busiest', busiest.comments, { community: '{community}' }), {
        community: <BidiText text={actorName(busiest.community)} />,
      })}
    </EmptyState>
  );
}
