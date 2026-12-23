import { GridList } from '@feddit-core/ui/components/grid-list';
import { IconButton } from '@feddit-core/ui/components/icon-button';
import { neutraliseBidi } from '@feddit-core/ui/components/handle';
import { Trash2Icon } from '@feddit-core/ui/components/icons';
import { Text } from '@feddit-core/ui/components/text';
import { Time } from '@feddit-core/ui/components/time';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { bareAddress } from '../-fields.ts';
import type { Draft } from './drafts.ts';

/** The drafts, in the menu's popover or sheet (drafts-menu.tsx): each opens by its row and goes by its button. */
export default function DraftsList({
  drafts,
  onOpen,
  onDelete,
}: {
  drafts: readonly Draft[];
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const { t, locale } = useTranslate();
  if (drafts.length === 0)
    return (
      <Text as="p" size="sm" color="muted" className="cmp__flat">
        {t('composer', 'drafts.none')}
      </Text>
    );
  return (
    <GridList
      aria-label={t('composer', 'drafts')}
      className="cmp-drafts"
      onAction={(item) => item?.id !== undefined && onOpen(String(item.id))}
    >
      {drafts.map(({ id, title, body, url, community, savedAt }) => {
        const words = title.trim() || body.trim().split('\n', 1)[0] || bareAddress(url);
        const name = neutraliseBidi(words, '');
        return (
          <GridList.Item key={id} id={id} textValue={name}>
            <span className="cmp-row">
              <Text variant="label" size="sm">
                <bdi>{name}</bdi>
              </Text>
              <Text size="sm" color="muted">
                {community?.name ? <bdi>{neutraliseBidi(community.name, '')}</bdi> : !community && t('composer', 'drafts.noCommunity')}
                {(community === null || community.name) && ' \u00b7 '}
                {savedAt ? <Time iso={savedAt} locale={locale} /> : t('composer', 'drafts.earlier')}
              </Text>
            </span>
            <IconButton
              aria-label={t('composer', 'drafts.delete', { name })}
              size="sm"
              variant="danger-ghost"
              onActivate={() => onDelete(id)}
            >
              <Trash2Icon />
            </IconButton>
          </GridList.Item>
        );
      })}
    </GridList>
  );
}
