import { avatarKey } from '@feddit-core/ui/components/avatar';
import { CommandPalette } from '@feddit-core/ui/components/command-palette';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { BidiText, Handle } from '@feddit-core/ui/components/handle';
import { CompassIcon } from '@feddit-core/ui/components/icons';
import { RowAvatar } from '@feddit-core/ui/components/row-avatar';
import { Text } from '@feddit-core/ui/components/text';
import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { translatePlural } from '../../../i18n/translate.ts';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { usePhone } from '../../../shell/rail-info.tsx';
import type { AlreadyThere } from '../../-cross-posts/discussions.ts';
import type { ChooserLine, PickerCommunity } from '../-types.ts';
import { pickerGroups } from './picker-groups.ts';

const root = getRouteApi('__root__');

/**
 * Create post's list of communities, loaded when it is first wanted (community-pill.tsx): the person's own first, then
 * the rest, each with its picture, its site, its members where they are known and a line about it, and last the
 * directory. One that does not take the person's post is there with the reason, not to be chosen. A palette over the
 * page, and on a phone a sheet as tall as the window lets it be.
 */
export function Chooser({
  communities,
  truncated,
  lines,
  onChoose,
  onBrowse,
  onClose,
  already,
}: {
  communities: readonly PickerCommunity[];
  /** The loader cut the list at its cap. */
  truncated: boolean;
  /** Pictures and descriptions by community id; null until they arrive. */
  lines: Record<string, ChooserLine> | null;
  onChoose: (community: PickerCommunity) => void;
  onBrowse: () => void;
  onClose: () => void;
  /** Which communities have the attached link: their rows say so in place of their description. */
  already: AlreadyThere | null;
}) {
  const { t, locale } = useTranslate();
  const phone = usePhone();
  const [query, setQuery] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const shell = root.useLoaderData({ select: ({ shell }) => shell });
  const joinedIds = useMemo(() => new Set([...shell.local, ...shell.remote].map(({ id }) => id)), [shell]);
  const { joined, others } = pickerGroups(communities, joinedIds, query);

  // Mux gap: a palette inside a Dialog leaves focus on the dialog, not on its own field.
  useEffect(() => {
    if (!phone) return;
    const frame = requestAnimationFrame(() => field.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [phone]);

  const row = (community: PickerCommunity) => {
    const { id, name, handle, initial, subscribers, closed } = community;
    const line = lines?.[id];
    const has = already?.posts[id] !== undefined;
    const fact = closed
      ? t('composer', `community.closed.${closed}`)
      : subscribers !== null && translatePlural(locale, 'composer', 'community.members', subscribers);
    return (
      <CommandPalette.Item
        key={id}
        id={id}
        textValue={name}
        disabled={closed !== null}
        onActivate={() => {
          onChoose(community);
          onClose();
        }}
      >
        <RowAvatar
          src={line?.picture ?? null}
          initial={initial}
          colourKey={avatarKey('!', handle)}
          size="md"
          className="cmp-row__picture"
        />
        <span className="cmp-row">
          <Text slot="label" variant="label" size="md" color={closed ? 'muted' : undefined}>
            <BidiText text={name} />
          </Text>
          {/* One description, so the row is read as its name, then all of this, the reason it is closed included. */}
          <Text slot="description" size="sm" color="muted" className="cmp-row__facts">
            <Handle prefix="!" handle={handle} />
            {fact && ` \u00b7 ${fact}`}
            {/* Its place is kept until the lines arrive, so the rows do not move under the pointer. */}
            {(has || lines === null || line?.about) && (
              <span data-line={closed ? 'closed' : 'open'}>
                {has ? (
                  <Text variant="label" size="sm">
                    {t('composer', 'already')}
                  </Text>
                ) : line?.about ? (
                  <BidiText text={line.about} />
                ) : (
                  '\u00a0'
                )}
              </span>
            )}
          </Text>
        </span>
      </CommandPalette.Item>
    );
  };

  const name = t('composer', 'community.choose');
  const search = t('composer', 'community.search');
  const none = joined.length + others.length === 0;
  const list = (
    <CommandPalette.Content autoFocusFirst>
      <CommandPalette.SearchField aria-label={search}>
        <CommandPalette.Input
          ref={field}
          aria-label={search}
          placeholder={t('composer', 'community.search.short')}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          // Escape empties the field first, and closes the list from an empty one (components/community-finder.tsx).
          onKeyDown={(event) => {
            if (event.key === 'Escape' && query !== '') setQuery('');
          }}
          autoFocus
          autoComplete="off"
          spellCheck={false}
        />
        <CommandPalette.ClearButton aria-label={t('composer', 'community.search.clear')} onClick={() => setQuery('')} />
      </CommandPalette.SearchField>
      <CommandPalette.ListBox aria-label={t('composer', 'community.list')}>
        {joined.length > 0 && (
          <CommandPalette.Section id="joined">
            <CommandPalette.SectionHeader>{t('composer', 'community.joined')}</CommandPalette.SectionHeader>
            {joined.map(row)}
          </CommandPalette.Section>
        )}
        {others.length > 0 && (
          <CommandPalette.Section id="others">
            <CommandPalette.SectionHeader>{t('composer', 'community.others')}</CommandPalette.SectionHeader>
            {others.map(row)}
          </CommandPalette.Section>
        )}
        <CommandPalette.Section id="elsewhere">
          <CommandPalette.SectionHeader>
            {none ? t('composer', query ? 'community.none' : 'community.empty') : t('composer', 'community.elsewhere')}
          </CommandPalette.SectionHeader>
          <CommandPalette.Item
            id="browse"
            textValue={t('composer', 'community.browse')}
            onActivate={() => {
              onClose();
              onBrowse();
            }}
          >
            <CommandPalette.ItemIcon>
              <CompassIcon />
            </CommandPalette.ItemIcon>
            <span className="cmp-row">
              <Text slot="label" variant="label" size="md">
                {t('composer', 'community.browse')}
              </Text>
              {truncated && (
                <Text slot="description" size="sm" color="muted">
                  {t('composer', 'community.truncated')}
                </Text>
              )}
            </span>
          </CommandPalette.Item>
        </CommandPalette.Section>
      </CommandPalette.ListBox>
    </CommandPalette.Content>
  );
  const change = (open: boolean) => !open && onClose();
  if (phone)
    return (
      <Dialog
        presentation="sheet"
        title={name}
        open
        onOpenChange={change}
        panelClassName="cmp-chooser"
        contentClassName="cmp-chooser__content"
      >
        <CommandPalette.Root open>{list}</CommandPalette.Root>
      </Dialog>
    );
  return (
    <CommandPalette.Root open onOpenChange={change}>
      <CommandPalette.Backdrop scrim>
        <CommandPalette.Popup>
          <CommandPalette.Title>{name}</CommandPalette.Title>
          <CommandPalette.Close aria-label={t('composer', 'close')} />
          {list}
        </CommandPalette.Popup>
      </CommandPalette.Backdrop>
    </CommandPalette.Root>
  );
}
