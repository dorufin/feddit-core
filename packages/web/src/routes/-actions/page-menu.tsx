import type { ActorRef } from '@feddit-core/schema/views';
import type { CommentMenuSection } from '@feddit-core/ui/components/comment-thread';
import { FeedRowActions, type FeedRowChoice } from '@feddit-core/ui/components/feed-row-actions';
import { neutraliseBidi } from '@feddit-core/ui/components/handle';
import { absoluteUrl, copyLink } from '@feddit-core/ui/components/share-link.ts';
import { useToast } from '@feddit-core/ui/components/toast';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslate } from '../../i18n/use-translate.ts';
import { openInRouter } from '../../shell/client-links.ts';
import { useReportBlock } from '../index/-feed/row-menu.ts';
import { isLink, type ModForm, type ModItem } from '../modlog/-ui/mod-tools.tsx';

/**
 * Whether the aside's Moderation panel is on the page now: CSS decides (shell.css's two queries, and the page's own
 * About tab). Not when the browser cannot tell (checkVisibility is missing before Safari 17.4), so the menu has the tools too.
 */
const asideHasTools = () => document.querySelector('.mod-rail')?.checkVisibility?.() ?? false;

/**
 * The More menu in the header of a person's or a community's page at `path`, a feed row's (FeedRowActions): Copy link
 * for everyone, `settings` when given, Report, and Block unless the viewer blocks them already. A moderator's `tools`
 * join it where the aside that holds them gives way, decided as the menu opens: a link opens in the app, a form its
 * dialog (`onOpen`). Copy link answers in a toast. Once an Unblock on the page has gone through, its button is gone:
 * focus, if it went with it, comes to the menu's trigger.
 */
export function PageMenu({
  kind,
  actor,
  path,
  list,
  blocked,
  settings,
  tools,
  sections = [],
  onOpen,
}: {
  kind: 'person' | 'community';
  actor: ActorRef;
  path: string;
  /** The menu's name: "Profile actions". */
  list: string;
  blocked: boolean;
  settings?: FeedRowChoice | undefined;
  tools: readonly ModItem[];
  /** More choices at the menu's end at every width, each part under its title (a site admin's). */
  sections?: readonly CommentMenuSection[];
  onOpen?: (form: ModForm) => void;
}) {
  const { t } = useTranslate();
  const router = useRouter();
  const toast = useToast();
  const hydrated = useHydrated();
  const more = useReportBlock({ kind, target: { kind: 'actor', id: actor.id }, author: actor, removed: false, deleted: false }, path);
  const [withTools, setWithTools] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const blockedId = useRef<string>(undefined);
  useEffect(() => {
    if (!blocked && blockedId.current === actor.id && document.activeElement === document.body)
      trigger.current?.focus({ preventScroll: true });
    blockedId.current = blocked ? actor.id : undefined;
  }, [blocked, actor.id]);
  const copy = async () => {
    const copied = (await copyLink(absoluteUrl(path))) === 'copied';
    toast.add(t('feeds', copied ? 'row.copied' : 'row.copyFailed'), { variant: copied ? 'success' : 'danger' });
  };
  return (
    <>
      <FeedRowActions
        size="md"
        variant="outline"
        labels={{
          more: t('feeds', 'row.more', { title: neutraliseBidi(actor.displayName || actor.name, '') }),
          list,
          copy: t('feeds', 'row.copy'),
        }}
        onCopy={() => void copy()}
        disabled={!hydrated}
        settings={settings}
        report={more.report}
        block={blocked ? undefined : more.block}
        blocks={kind}
        sections={[
          ...(withTools
            ? [
                {
                  id: 'mod',
                  title: t('modlog', 'tools.menu'),
                  items: tools.map((item) => ({
                    id: item.id,
                    label: item.label,
                    onAction: () => (isLink(item) ? openInRouter(router, item.href) : onOpen?.(item)),
                  })),
                },
              ]
            : []),
          ...sections,
        ]}
        onOpen={() => setWithTools(!asideHasTools())}
        busy={more.busy}
        triggerRef={trigger}
      />
      {more.dialog}
    </>
  );
}
