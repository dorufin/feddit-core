import { Avatar, avatarKey } from '@feddit-core/ui/components/avatar';
import { Badge, type BadgeLabels } from '@feddit-core/ui/components/badge';
import { BidiText, Handle, neutraliseBidi } from '@feddit-core/ui/components/handle';
import { Text } from '@feddit-core/ui/components/text';
import type { ReactNode } from 'react';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import type { ProfileData } from '../-load.ts';

/** The person's picture, or their initial, at the header's own size (profile.css: 96px, 56px on a phone). */
function Picture({ data, name }: { data: ProfileData; name: string }) {
  const { t } = useTranslate();
  return (
    // Without a picture the initial is decorative: the heading names the person.
    <Avatar.Root size="var(--prof-avatar)" aria-hidden={data.avatarSrc ? undefined : 'true'} colorKey={avatarKey('@', data.person.handle)}>
      {data.avatarSrc && <Avatar.Image src={data.avatarSrc} alt={t('profiles', 'card.avatar', { name })} />}
      <Avatar.Fallback>{data.initial}</Avatar.Fallback>
    </Avatar.Root>
  );
}

/**
 * The person at the top of their page: picture, then name, badges and handle, with `actions` at the row's end
 * (`wide` when a button stands beside the menu, so a phone puts them under the name). `children` follow across the
 * header: the bio, and what stands in for the aside (profile-page.tsx). A region named Profile; shared by the
 * profile and its edit page.
 */
export function ProfileHero({
  data,
  actions,
  wide = false,
  children,
}: {
  data: ProfileData;
  actions?: ReactNode;
  wide?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslate();
  const { person, badges } = data;
  const name = person.displayName || person.name;
  const roles: BadgeLabels = { admin: t('profiles', 'badge.admin'), moderator: t('profiles', 'badge.moderator'), op: '' };
  return (
    <section className="prof-hero" aria-label={t('profiles', 'card.label')}>
      {/* A remote name may carry directional controls: the heading isolates it (BidiText), the alt text drops them (and the initial, made on the server). */}
      <Picture data={data} name={neutraliseBidi(name, '')} />
      <div className="prof-hero__id">
        <div className="prof-hero__title">
          <Text as="h1" variant="title" size="md" className="prof-name">
            <BidiText text={name} />
          </Text>
          {data.state === 'live' && (badges.admin || badges.moderator || badges.bot || badges.you) && (
            <span className="prof-badges">
              {badges.admin && <Badge kind="admin" labels={roles} />}
              {badges.moderator && <Badge kind="moderator" labels={roles} />}
              {badges.bot && <Badge kind="bot">{t('profiles', 'badge.bot')}</Badge>}
              {badges.you && <Badge kind="you">{t('profiles', 'badge.you')}</Badge>}
            </span>
          )}
        </div>
        <Text as="p" variant="mono" size="sm" color="muted" className="prof-handle">
          <Handle prefix="@" handle={person.handle} />
        </Text>
      </div>
      {actions && (
        <div className="prof-actions" data-wide={wide || undefined}>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
