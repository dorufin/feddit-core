import { Badge } from '@feddit-core/ui/components/badge';
import { CommunityList } from '@feddit-core/ui/components/community-list';
import { ActorName, BidiText } from '@feddit-core/ui/components/handle';
import { Time } from '@feddit-core/ui/components/time';
import { translatePlural } from '../../i18n/translate.ts';
import { useTranslate } from '../../i18n/use-translate.ts';
import { postPath } from '../../shell/paths.ts';
import { rich } from '../modlog/-ui/rich.tsx';
import type { Discussions } from './discussions.ts';

/** The discussions of a link as the directory's community rows, each the way to its own; the one being read (`id`) has its mark. */
export function AlsoList({
  id,
  found: { now, items },
  onChoose,
}: {
  id: string;
  found: Discussions;
  /** Runs as an entry opens in this tab: what holds the list shuts. */
  onChoose?: () => void;
}) {
  const { t, locale } = useTranslate();
  return (
    <div className="also-list">
      <CommunityList
        view="list"
        size="xs"
        label={t('posts', 'also.list')}
        items={items.map(({ id: postId, community, picture, initial, author, publishedAt, comments, points }) => ({
          id: postId,
          href: postPath(postId),
          onClick: (event) => {
            if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) onChoose?.();
          },
          handle: community.handle,
          initial,
          iconSrc: picture,
          title: (
            <>
              <ActorName actor={community} />
              {postId === id && (
                <>
                  {' '}
                  <Badge>{t('posts', 'also.this')}</Badge>
                </>
              )}
            </>
          ),
          meta: (
            <>
              <span className="also-list__line">
                {[translatePlural(locale, 'posts', 'comments', comments), translatePlural(locale, 'posts', 'also.points', points)].join(
                  ' \u00b7 ',
                )}
              </span>
              <span className="also-list__line">
                {rich(t('posts', 'also.by', { age: '{age}', author: '{author}' }), {
                  age: <Time iso={publishedAt} locale={locale} now={new Date(now)} />,
                  author: <BidiText text={author} />,
                })}
              </span>
            </>
          ),
        }))}
      />
    </div>
  );
}
