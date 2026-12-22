import { avatarKey } from '@feddit-core/ui/components/avatar';
import { Badge } from '@feddit-core/ui/components/badge';
import { Button } from '@feddit-core/ui/components/button';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { BidiText, communityName, Handle } from '@feddit-core/ui/components/handle';
import { EllipsisIcon } from '@feddit-core/ui/components/icons';
import { Link } from '@feddit-core/ui/components/link';
import { Menu } from '@feddit-core/ui/components/menu';
import { RowAvatar } from '@feddit-core/ui/components/row-avatar';
import { Text } from '@feddit-core/ui/components/text';
import { Time } from '@feddit-core/ui/components/time';
import { useToast } from '@feddit-core/ui/components/toast';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { translatePlural } from '../../../../i18n/translate.ts';
import { useTranslate } from '../../../../i18n/use-translate.ts';
import { adminPaths } from '../../../../shell/paths.ts';
import { focusSoon, postFields, postForm } from '../../../c/-ui/removal-post.ts';
import { AdminRow } from '../../-rows.tsx';
import type { Tab } from '../-read.ts';
import { pathOf, type CommunityRow } from '../-shared.ts';
import { refusal } from './errors.ts';

export const titleOf = ({ title, handle }: Pick<CommunityRow, 'title' | 'handle'>) => communityName({ displayName: title, name: handle });

/** Where the row's own button is, once a change has put another in its place. */
export const rowButton = (id: string, act = '') => `[data-row="${id}"] button${act && `[data-act="${act}"]`}`;

/** A message with a <time> or a name in it. */
function withParts(message: string, parts: Record<string, ReactNode>): ReactNode[] {
  return message.split(/(\{\w+\})/).map((piece, index) => <span key={index}>{parts[piece.slice(1, -1)] ?? piece}</span>);
}

/** A plain press: a new tab or a modified click keeps the link's own behaviour. */
const plain = (event: MouseEvent) =>
  !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** A link in a button's look, which a plain press handles in the page instead (a dialog); without scripts it is followed. */
export function PressLink({ onPress, ...link }: Parameters<typeof ButtonLink>[0] & { onPress: () => void }) {
  return (
    <ButtonLink
      {...link}
      aria-haspopup="dialog"
      onClick={(event) => {
        if (!plain(event)) return;
        event.preventDefault();
        onPress();
      }}
    />
  );
}

/**
 * One community: who it is, how many here joined it, when it last posted, and whether it is on Home, or who removed
 * it and why. Its actions are plain forms, sent by fetch once hydrated and answered in a toast; Remove asks first.
 */
export function Row({
  row,
  shows,
  removedOnly,
  back,
  hasAccount,
  removeHref,
  onAsk,
  onAdd,
  onChanged,
  children,
}: {
  row: CommunityRow;
  shows: Tab['homeShows'];
  /** The list holds removed ones alone, which need not say so. */
  removedOnly: boolean;
  back: string;
  /** The site has its account; until then the first community put on Home goes through Add, which asks for its name. */
  hasAccount: boolean;
  removeHref: string;
  onAsk: () => void;
  onAdd: () => void;
  /** Reads the row again after a change; resolves once it is drawn. */
  onChanged: () => Promise<void>;
  children?: ReactNode;
}) {
  const { t, locale } = useTranslate();
  const toast = useToast();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const title = titleOf(row);
  const { removal, onHome } = row;
  const time = (iso: string) => <Time iso={iso} locale={locale} />;

  const send = async (post: () => ReturnType<typeof postForm>, done: string, then?: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      const answer = await post();
      if (answer.ok) {
        await onChanged();
        toast.add(done, { variant: 'success' });
        then?.();
      } else toast.add(refusal(t, answer.error), { variant: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>, done: string, then?: () => void) => {
    event.preventDefault();
    const form = event.currentTarget;
    void send(() => postForm(form), done, then);
  };
  const joinAgain = { intent: 'join', community: row.id, back };

  const homeAct = onHome ? 'off' : 'put';
  const homeLabel = t('home', `row.${homeAct}.${shows}`);
  const homeName = t('home', 'row.action', { action: homeLabel, title });
  return (
    <AdminRow
      rowId={row.id}
      lead={<RowAvatar src={row.iconSrc} initial={row.initial} colourKey={avatarKey('!', row.handle)} className="ac-avatar" size="sm" />}
      title={
        <Link href={pathOf(row)}>
          <BidiText text={title} />
        </Link>
      }
      name={<Handle prefix="!" handle={row.handle} />}
      status={
        removal ? (
          !removedOnly && <Badge tone="danger">{t('home', 'filter.removed')}</Badge>
        ) : (
          <>
            {row.joinedBySite === 'waiting' && <Badge tone="warning">{t('home', 'line.waiting')}</Badge>}
            {/* Its posts hang on a member, or do not come: Ask to join again mends it. */}
            {onHome && !row.local && row.joinedBySite === 'no' && <Badge tone="warning">{t('home', 'row.notJoined')}</Badge>}
            {row.quiet && <Badge tone="neutral">{t('home', 'row.quiet')}</Badge>}
            {onHome && <Badge tone={shows === 'chosen' ? 'success' : 'neutral'}>{t('home', `filter.home.${shows}`)}</Badge>}
          </>
        )
      }
      details={
        removal
          ? [
              withParts(t('home', removal.by ? 'row.removedBy' : 'row.removed', { time: '{time}', admin: '{admin}' }), {
                time: time(removal.at),
                admin: removal.by && <BidiText text={`@${removal.by.split('@')[0]}`} />,
              }),
            ]
          : [
              translatePlural(locale, 'home', 'row.members', row.members),
              row.askedAt && withParts(t('home', 'row.asked', { time: '{time}' }), { time: time(row.askedAt) }),
              row.lastPostAt
                ? withParts(t('home', 'row.lastPost', { time: '{time}' }), { time: time(row.lastPostAt) })
                : !row.askedAt && t('home', 'row.noPosts'),
            ]
      }
      end={
        removal ? (
          <form
            method="post"
            action={pathOf(row)}
            aria-busy={busy}
            onSubmit={(event) => submit(event, t('home', 'done.restored', { title }), () => focusSoon(rowButton(row.id)))}
          >
            <input type="hidden" name="intent" value="restore" />
            <input type="hidden" name="redirect" value={back} />
            <Button
              type="submit"
              size="sm"
              variant="neutral"
              pending={busy}
              data-act="restore"
              aria-label={t('home', 'row.restore.label', { title })}
            >
              {t('home', 'row.restore')}
            </Button>
          </form>
        ) : (
          <>
            {!row.local &&
              (onHome || hasAccount ? (
                <form
                  method="post"
                  action={adminPaths.communities}
                  aria-busy={busy}
                  onSubmit={(event) => submit(event, t('home', `done.${homeAct}.${shows}`, { title }))}
                >
                  <input type="hidden" name="intent" value={homeAct} />
                  <input type="hidden" name="community" value={row.id} />
                  <input type="hidden" name="back" value={back} />
                  <Button type="submit" size="sm" variant="neutral" pending={busy} aria-label={homeName}>
                    {homeLabel}
                  </Button>
                </form>
              ) : (
                <PressLink
                  href={`${adminPaths.communities}?${new URLSearchParams({ add: row.handle })}`}
                  size="sm"
                  variant="neutral"
                  aria-label={homeName}
                  onPress={onAdd}
                >
                  {homeLabel}
                </PressLink>
              ))}
            <PressLink
              href={removeHref}
              size="sm"
              variant="danger-ghost"
              aria-label={t('home', 'row.remove.label', { title })}
              onPress={() => !busy && onAsk()}
            >
              {t('home', 'row.remove')}
            </PressLink>
            {onHome && !row.local && (
              <>
                <span className="adm-needs-script">
                  <Menu.Root>
                    <Menu.Trigger iconOnly size="sm" aria-label={t('home', 'row.more', { title })} disabled={!hydrated || busy}>
                      <EllipsisIcon />
                    </Menu.Trigger>
                    <Menu.Popup placement="bottom-end">
                      <Menu.List aria-label={t('home', 'row.menu')}>
                        <Menu.Item
                          id="join"
                          textValue={t('home', 'row.join')}
                          onAction={() =>
                            void send(
                              () => postFields(adminPaths.communities, new URLSearchParams(joinAgain)),
                              t('home', 'done.join', { title }),
                            )
                          }
                        >
                          {t('home', 'row.join')}
                        </Menu.Item>
                      </Menu.List>
                    </Menu.Popup>
                  </Menu.Root>
                </span>
                {!hydrated && (
                  <form method="post" action={adminPaths.communities} className="adm-no-script">
                    {Object.entries(joinAgain).map(([name, value]) => (
                      <input key={name} type="hidden" name={name} value={value} />
                    ))}
                    <Button type="submit" size="sm" variant="neutral">
                      {t('home', 'row.join')}
                    </Button>
                  </form>
                )}
              </>
            )}
          </>
        )
      }
    >
      {removal?.reason && (
        <Text as="p" size="sm" className="adm-break">
          {removal.reason}
        </Text>
      )}
      {children}
    </AdminRow>
  );
}
