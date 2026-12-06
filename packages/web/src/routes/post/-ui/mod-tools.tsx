import { Button } from '@feddit-core/ui/components/button';
import { BidiText } from '@feddit-core/ui/components/handle';
import { ShieldIcon } from '@feddit-core/ui/components/icons';
import { Menu } from '@feddit-core/ui/components/menu';
import { RailPanel } from '@feddit-core/ui/components/rail-panel';
import { Text } from '@feddit-core/ui/components/text';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import type { ContentActionProps } from '../../-actions/props.ts';
import { BanFields, PanelDialog, ReasonFields } from '../../modlog/-ui/panels.tsx';
import { placeholders, withNames } from '../../modlog/-ui/rich.tsx';

// A moderator's tools for the post, in the page's aside (the rail's Moderation panel) and, where the rail
// has given way, the action row's Mod tools menu: each opens its form in a dialog. Both need scripts, so
// post.css hides them without, and the post keeps its own panels then (actions/moderate.tsx).

export type ModDialogKind = 'remove' | 'restore' | 'ban';

/** What the viewer may do to the post, by ContentModerate's own rules; null when nothing. */
export function postModTools(actions: ContentActionProps | null) {
  if (!actions) return null;
  const { viewer, author, removed, deleted } = actions;
  if (!viewer.moderator && !viewer.admin) return null;
  const content: 'remove' | 'restore' | null = deleted ? null : removed ? 'restore' : 'remove';
  const ban = author.id !== viewer.actorId && author.kind === 'Person';
  return content || ban ? { content, ban } : null;
}

export type PostModTools = NonNullable<ReturnType<typeof postModTools>>;

/**
 * Which dialog is open, for one post. Besides the buttons, an address that names a panel of this post opens
 * it, on arrival and on each navigation: `?modFor=content:<post>` (a refusal comes back so), and
 * `?modFor=ban:<author>` (a person card's Ban) unless its fragment names another panel, such as a comment's
 * by the same author. A closed dialog keeps its kind, so it does not change words as it leaves.
 */
export function usePostModDialog(actions: ContentActionProps | null, tools: PostModTools | null) {
  const post = actions?.target.id;
  const [shown, setShown] = useState<{ kind: ModDialogKind; post: string; open: boolean } | null>(null);
  const router = useRouter();
  const location = useLocation();
  const modFor = new URLSearchParams(location.searchStr).get('modFor');
  const hash = location.hash.replace(/^#/, '');
  let named: ModDialogKind | null = null;
  if (actions && tools?.content && modFor === `content:${actions.target.id}`) named = tools.content;
  else if (actions && tools?.ban && modFor === `ban:${actions.author.id}` && (!hash || hash === `mod-ban-${actions.target.id}`))
    named = 'ban';
  // Once per navigation: a success's reload, which turns Remove into Restore, does not open it again.
  const entry = location.state.__TSR_key ?? location.href;
  const handled = useRef<string>(undefined);
  useEffect(() => {
    if (!named || !post || handled.current === entry) return;
    handled.current = entry;
    setShown({ kind: named, post, open: true });
  }, [named, post, entry]);
  const here = shown?.post === post ? shown : null;
  return {
    shown: here,
    open: (kind: ModDialogKind) => {
      if (post) setShown({ kind, post, open: true });
    },
    // Closed, the address no longer names it, so the same link (a card's Ban again) opens it once more.
    close: () => {
      setShown((current) => current && { ...current, open: false });
      if (!named) return;
      const params = new URLSearchParams(location.searchStr);
      params.delete('modFor');
      params.delete('modError');
      const search = params.size ? `?${params}` : '';
      void router.navigate({ href: `${location.pathname}${search}`, replace: true, resetScroll: false });
    },
  };
}

/** The aside's Moderation panel: Remove (or Restore) and Ban author side by side, wrapping when they do not fit. */
export function ModerationPanel({ tools, onOpen }: { tools: PostModTools; onOpen: (kind: ModDialogKind) => void }) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  const content = tools.content;
  return (
    <RailPanel title={t('posts', 'rail.moderation')} className="post-mod">
      <div className="post-mod__actions">
        {content && (
          <Button variant="neutral" size="sm" aria-haspopup="dialog" disabled={!hydrated} onActivate={() => onOpen(content)}>
            {t('modlog', `panel.${content}.post`)}
          </Button>
        )}
        {tools.ban && (
          <Button variant="neutral" size="sm" aria-haspopup="dialog" disabled={!hydrated} onActivate={() => onOpen('ban')}>
            {t('modlog', 'panel.ban.author')}
          </Button>
        )}
      </div>
    </RailPanel>
  );
}

/**
 * The action row's Mod tools: the same two as a menu, shown only where the rail has given way (post.css, by the
 * rail's own query). Mux gap: Menu.Trigger has no Button look, so it takes Button's class and attributes, as
 * ButtonLink does.
 */
export function ModToolsMenu({ tools, onOpen }: { tools: PostModTools; onOpen: (kind: ModDialogKind) => void }) {
  const { t } = useTranslate();
  const hydrated = useHydrated();
  const content = tools.content;
  return (
    <Menu.Root className="post-mod-open">
      <Menu.Trigger className="muxui-button" data-muxui-variant="ghost" data-muxui-size="sm" disabled={!hydrated}>
        <span className="muxui-button__label">
          <ShieldIcon aria-hidden="true" />
          <Text className="post-mod-open__label">{t('communities', 'mod.tools')}</Text>
        </span>
      </Menu.Trigger>
      <Menu.Popup placement="bottom-start">
        <Menu.List aria-label={t('communities', 'mod.tools')}>
          {content && (
            <Menu.Item id="content" onAction={() => onOpen(content)}>
              {t('modlog', `panel.${content}.post`)}
            </Menu.Item>
          )}
          {tools.ban && (
            <Menu.Item id="ban" onAction={() => onOpen('ban')}>
              {t('modlog', 'panel.ban.author')}
            </Menu.Item>
          )}
        </Menu.List>
      </Menu.Popup>
    </Menu.Root>
  );
}

/** The forms of the post's moderate slot (ContentModerate's), each in its dialog: one open at a time. */
export function PostModDialogs({
  actions,
  tools,
  shown,
  onClose,
}: {
  actions: ContentActionProps;
  tools: PostModTools;
  shown: { kind: ModDialogKind; open: boolean } | null;
  onClose: () => void;
}) {
  const { t } = useTranslate();
  const { target, author, community, back } = actions;
  // Handles from other servers, isolated in the sentences that name them.
  const names = { author: `@${author.handle}`, community: `!${community.handle}` };
  const say = (key: 'panel.target' | 'panel.ban.who') => withNames(t('modlog', key, placeholders(names)), names);
  const content = shown && shown.kind !== 'ban' ? shown.kind : tools.content;
  const change = (open: boolean) => !open && onClose();
  return (
    <>
      {content && (
        <PanelDialog
          title={t('modlog', `panel.${content}.post`)}
          open={shown?.open === true && shown.kind === content}
          onOpenChange={change}
          panel={`content:${target.id}`}
          intent={content}
          fields={{ kind: 'post', id: target.id }}
          back={back}
          submit={t('modlog', `panel.submit.${content}`)}
        >
          <Text as="p" size="sm" color="muted" className="mod-note">
            {say('panel.target')}
          </Text>
          <ReasonFields required={content === 'remove'} id={`${content}-${target.id}`} />
        </PanelDialog>
      )}
      {tools.ban && (
        <PanelDialog
          // One run, as the in-post panel's summary.
          title={<BidiText text={t('modlog', 'panel.ban.title', names)} />}
          open={shown?.open === true && shown.kind === 'ban'}
          onOpenChange={change}
          panel={`ban:${author.id}`}
          intent="ban"
          fields={{ community: community.id, person: author.id }}
          back={back}
          submit={t('modlog', 'panel.submit.ban')}
        >
          <Text as="p" size="sm" color="muted" className="mod-note">
            {say('panel.ban.who')}
          </Text>
          <BanFields id={`ban-${target.id}`} person={author.id} community={community.id} />
          <ReasonFields required id={`ban-${target.id}`} />
        </PanelDialog>
      )}
    </>
  );
}
