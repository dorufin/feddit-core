import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { actorName, BidiText } from '@feddit-core/ui/components/handle';
import { Notice } from '@feddit-core/ui/components/notice';
import { Time } from '@feddit-core/ui/components/time';
import { translatePlural } from '../../../i18n/translate.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { postPath } from '../../../shell/paths.ts';
import type { AlreadyThere } from '../../-cross-posts/discussions.ts';
import { rich } from '../../modlog/-ui/rich.tsx';

/** Said once a community is chosen that has the link: with the way to that post, in a new tab, and never a refusal. */
export function AlreadyNotice({ community, already }: { community: string | undefined; already: AlreadyThere | null }) {
  const { t, locale } = useTranslate();
  const post = community === undefined ? undefined : already?.posts[community];
  if (!already || !post) return null;
  return (
    <Notice
      role="status"
      className="cmp__said"
      title={rich(t('composer', 'already.title', { community: '{community}' }), {
        community: <BidiText text={actorName(post.community)} />,
      })}
      action={
        <ButtonLink href={postPath(post.id)} target="_blank" variant="neutral" size="sm">
          {t('composer', 'already.open')}
        </ButtonLink>
      }
    >
      {rich(translatePlural(locale, 'composer', 'already.facts', post.comments, { age: '{age}', author: '{author}' }), {
        age: <Time iso={post.publishedAt} locale={locale} now={new Date(already.now)} />,
        author: <BidiText text={post.author} />,
      })}
    </Notice>
  );
}
