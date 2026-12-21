import { FactList, type Fact } from '@feddit-core/ui/components/fact-list';
import { Prose } from '@feddit-core/ui/components/prose';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { useDate } from '../../../auth/-ui/page.tsx';
import { softwareName } from '../../../instances/-software.ts';
import type { ProfileData } from '../-load.ts';

/**
 * What this server knows of a person: when they joined, what the lists hold for this viewer and, for a remote person,
 * their home's software when it is known and how fresh this copy is. The handle names the server, so nothing here does.
 */
function useFacts(data: ProfileData): Fact[] {
  const { t, locale } = useTranslate();
  const date = useDate();
  const count = (n: number) => new Intl.NumberFormat(locale).format(n);
  const software = softwareName(data.homeSoftware);
  return [
    { key: 'joined', label: t('profiles', 'card.joined'), value: date(data.joinedAt) },
    { key: 'posts', label: t('profiles', 'card.posts'), value: count(data.counts.posts) },
    { key: 'comments', label: t('profiles', 'card.comments'), value: count(data.counts.comments) },
    ...(software ? [{ key: 'software', label: t('facts', 'home.software'), value: software }] : []),
    ...(data.home
      ? [{ key: 'refreshed', label: t('profiles', 'rail.refreshed'), value: data.home.age ?? t('profiles', 'rail.never') }]
      : []),
  ];
}

/** The aside's About card: the bio, then the facts. On the About tab the bio is under the name instead (profile-page.tsx). */
export function AboutPanel({ data }: { data: ProfileData }) {
  const { t } = useTranslate();
  const bio = data.aboutHtml ?? data.bioHtml;
  return (
    <RailPanel title={t('profiles', 'tab.about')}>
      {bio && (
        <div className="pb-with-rail">
          <Prose html={bio} size="sm" />
        </div>
      )}
      <FactList size="xs" items={useFacts(data)} />
    </RailPanel>
  );
}

/** The facts in a line under the header, for a person the viewer blocks: with no tabs there is no About tab to hold them. */
export function AboutLine({ data }: { data: ProfileData }) {
  return <FactList layout="inline" className="prof-hero__facts" items={useFacts(data)} />;
}
