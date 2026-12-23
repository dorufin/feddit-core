import { FactList, type Fact } from '@feddit-core/ui/components/fact-list';
import { Prose } from '@feddit-core/ui/components/prose';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { JoinedDate } from '@feddit-core/ui/components/time';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import type { ProfileData } from '../-load.ts';

/** What the lists hold of a person for this viewer, and when they joined. The handle names their server, so nothing here does. */
function useFacts(data: ProfileData): Fact[] {
  const { t, locale } = useTranslate();
  const count = (n: number) => new Intl.NumberFormat(locale).format(n);
  return [
    { key: 'posts', label: t('profiles', 'card.posts'), value: count(data.counts.posts) },
    { key: 'comments', label: t('profiles', 'card.comments'), value: count(data.counts.comments) },
    { key: 'joined', label: t('profiles', 'card.joined'), value: <JoinedDate iso={data.joinedAt} locale={locale} /> },
  ];
}

/** The aside's About card: the facts, then the bio. On the About tab the bio is under the name instead (profile-page.tsx). */
export function AboutPanel({ data }: { data: ProfileData }) {
  const { t } = useTranslate();
  const bio = data.aboutHtml ?? data.bioHtml;
  return (
    <RailPanel title={t('profiles', 'about.title')}>
      <FactList layout="stats" items={useFacts(data)} />
      {bio && (
        <div className="pb-with-rail">
          <Prose html={bio} size="sm" />
        </div>
      )}
    </RailPanel>
  );
}

/** The same facts under the header, for a person the viewer blocks: with no tabs there is no About tab to hold them. */
export function AboutLine({ data }: { data: ProfileData }) {
  return <FactList layout="stats" className="prof-hero__facts" items={useFacts(data)} />;
}
