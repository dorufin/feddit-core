import { Fragment, useEffect, useRef, useState, type RefObject } from 'react';
import type { CommentMenuSection } from './comment-thread.tsx';
import { IconButton } from './icon-button.tsx';
import { BanIcon, BookmarkIcon, EllipsisIcon, ExternalLinkIcon, FlagIcon, SettingsIcon, UserXIcon } from './icons.tsx';
import { Menu } from './menu.tsx';
import { markConfirm, type SaveMark } from './save-confirm.ts';
import { ShareItems, type ShareChoices } from './share-menu.tsx';
import { Text } from './text.tsx';

export interface FeedRowActionsLabels {
  /** The trigger's name, for one post: "More actions for <title>". */
  more: string;
  /** The list's name: "Post actions". */
  list: string;
}

/**
 * The menu's Save (saves lane): Save with the outline bookmark, or once saved Saved with the filled one, named for
 * what a choice does ("Saved, Unsave"). A save on its way disables it and makes the trigger busy; then `mark`
 * shows on the trigger for a moment and `said` is the polite status (save-confirm.ts). `form` is the same choice
 * as a plain form (its action, its fields, and its name with the post's title), for a browser without scripts.
 */
export interface FeedRowSave {
  label: string;
  saved: boolean;
  /** The item's name while saved: "Saved, Unsave". */
  name?: string | undefined;
  onSave: () => void;
  pending?: boolean;
  mark?: SaveMark;
  said?: string;
  form?: { action: string; fields: Readonly<Record<string, string>>; label: string };
}

/**
 * A choice that needs the web app (the post page's report dialog, its block request): `label` names it, `run` does
 * it once the menu has closed and focus is back on the trigger, so a dialog it opens gives focus back there too.
 */
export interface FeedRowChoice {
  label: string;
  run: () => void;
}

/** Open at source: its words, and the post's address on its own server. */
export interface PostSource {
  label: string;
  href: string;
}

/**
 * Open at source, first in a post's More menu (a row's and the post page's): a link, so it opens in this tab and, with
 * a modified click, in a new one. Mux's Menu.Item is an anchor when it has an `href`, which its types leave out: the
 * link's attributes go in by a spread.
 */
export function PostSourceItem({ label, href }: PostSource) {
  const link = { href, rel: 'noopener noreferrer nofollow ugc' };
  return (
    <Menu.Item id="source" icon={<ExternalLinkIcon />} textValue={label} {...link}>
      {label}
    </Menu.Item>
  );
}

/** What a menu has of Report and Block, each when given (the web app decides who has them). */
export interface ReportBlock {
  report?: FeedRowChoice | undefined;
  block?: FeedRowChoice | undefined;
}

/**
 * Report and, apart, Block in a menu: a row's, a page's and a comment's. `apart`: something stands above them, so Block
 * has its separator without Report too. `choose` runs an item once the menu has closed. `busy` holds Block back.
 */
export function ReportBlockItems({
  report,
  block,
  blocks = 'person',
  busy,
  apart,
  choose,
}: ReportBlock & {
  /** Block's glyph. */
  blocks?: 'person' | 'community';
  busy?: boolean | undefined;
  apart: boolean;
  choose: (run: () => void) => () => void;
}) {
  return (
    <>
      {report && (
        <Menu.Item id="report" icon={<FlagIcon />} textValue={report.label} onAction={choose(report.run)}>
          {report.label}
        </Menu.Item>
      )}
      {block && (report || apart) && <Menu.Separator />}
      {block && (
        <Menu.Item
          id="block"
          icon={blocks === 'person' ? <UserXIcon /> : <BanIcon />}
          textValue={block.label}
          variant="danger"
          disabled={busy}
          onAction={choose(block.run)}
        >
          {block.label}
        </Menu.Item>
      )}
    </>
  );
}

/** The trigger's ellipsis, or the bookmark for a moment after a save (filled once saved). */
export function MoreTriggerIcon({ mark }: { mark: SaveMark | undefined }) {
  return mark ? <BookmarkIcon fill={mark.saved ? 'currentColor' : 'none'} /> : <EllipsisIcon />;
}

/**
 * A row's menu of more actions (PostRow's and CommentRow's `corner`), and a profile's or a community's (`size` md), in the post page's
 * More menu's order and look: Open at source (`source`, a post from another server), Save (when `save` is given), the `link` to copy (a page's
 * header) or to share (Compact on a phone, whose row has no Share button), Settings (one's own profile), Report and, apart, Block (each when given; the web app decides who has them; `blocks` picks Block's glyph, a name card's), then
 * the page's `sections`, each apart under its title (a moderator's tools). Choosing an item closes the menu, gives
 * focus back to the trigger, and only then runs the item, so a dialog it opens gives focus back to the trigger too. `busy` (a report dialog on its way, a block in flight) makes
 * the trigger busy as a save does. `link`'s items alone run at once (ShareItems); what they did is the page's to say (a
 * toast). `linkHidden`: the row shows its Share button, so the menu leaves them out; with nothing
 * else in it, a row draws the menu's button on a phone alone (post-row.css). With nothing at all there is no menu. Beside the menu is
 * Save's polite status, for screen readers only, as the trigger shows what it did (the post page's More menu answers
 * alike); it is always in the page, so a change to it is read out. The trigger needs scripts: disabled until
 * the page has hydrated, and gone without them. The server also sends a `save`'s `form`, a one-button form (a bookmark
 * named by the post) that feed-menus.css shows in the trigger's place only without scripts, so the row can still be
 * saved there and nobody else sees it. Both are Mux's small icon-only buttons, Share's size.
 */
export function FeedRowActions({
  labels,
  link,
  linkHidden,
  disabled,
  source,
  save,
  settings,
  report,
  block,
  blocks = 'person',
  sections = [],
  busy,
  size = 'sm',
  variant,
  onOpen,
  triggerRef,
}: ReportBlock & {
  labels: FeedRowActionsLabels;
  link?: Partial<ShareChoices> | undefined;
  linkHidden?: boolean;
  disabled?: boolean;
  source?: PostSource | undefined;
  save?: FeedRowSave;
  settings?: FeedRowChoice;
  blocks?: 'person' | 'community';
  sections?: readonly CommentMenuSection[];
  busy?: boolean;
  size?: 'sm' | 'md';
  /** The trigger's edge, in a page's header beside its other buttons; a row's has none. */
  variant?: 'outline';
  /** As the menu opens, before its items are drawn. */
  onOpen?: () => void;
  /** The trigger, for a page that moves focus to it. */
  triggerRef?: RefObject<HTMLButtonElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const own = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? own;
  const after = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (open || !after.current) return;
    const run = after.current;
    after.current = null;
    trigger.current?.focus({ preventScroll: true });
    run();
  }, [open, trigger]);
  /** An item's choice: run once the menu has closed and focus is back on the trigger (the effect above). */
  const choose = (run: () => void) => () => {
    after.current = run;
    setOpen(false);
  };
  const shown = sections.filter((section) => section.items.length > 0);
  const extra = Boolean(source || save || settings);
  const linkOnly = !extra && !report && !block && shown.length === 0;
  if (linkOnly && !link) return null;
  /** Something stands above Report and Block. */
  const above = extra || Boolean(link && !linkHidden);
  const form = disabled ? save?.form : undefined;
  const pending = save?.pending || busy;
  return (
    <>
      {form && (
        <form method="post" action={form.action} className="pb-save-form">
          {Object.entries(form.fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <IconButton type="submit" size="sm" aria-label={form.label}>
            <BookmarkIcon />
          </IconButton>
        </form>
      )}
      <Menu.Root
        className={linkOnly ? 'pb-post__link-menu' : undefined}
        open={open}
        onOpenChange={(next) => {
          if (next) onOpen?.();
          setOpen(next);
        }}
      >
        <Menu.Trigger
          ref={trigger}
          iconOnly
          size={size}
          variant={variant}
          aria-label={labels.more}
          disabled={disabled}
          pending={pending}
          aria-busy={pending || undefined}
          className="pb-save-trigger"
          data-confirm={markConfirm(save?.mark ?? null)}
        >
          <MoreTriggerIcon mark={save?.mark} />
        </Menu.Trigger>
        <Menu.Popup placement="bottom-end">
          <Menu.List aria-label={labels.list}>
            {source && <PostSourceItem {...source} />}
            {save && (
              <Menu.Item
                id="save"
                icon={<BookmarkIcon fill={save.saved ? 'currentColor' : 'none'} />}
                textValue={save.label}
                aria-label={save.saved ? save.name : undefined}
                onAction={choose(save.onSave)}
                disabled={save.pending}
              >
                {save.label}
              </Menu.Item>
            )}
            {!linkHidden && <ShareItems {...link} />}
            {settings && (
              <Menu.Item id="settings" icon={<SettingsIcon />} textValue={settings.label} onAction={choose(settings.run)}>
                {settings.label}
              </Menu.Item>
            )}
            <ReportBlockItems report={report} block={block} blocks={blocks} busy={busy} apart={above} choose={choose} />
            {shown.map((section, index) => (
              <Fragment key={section.id}>
                {(above || report || block || index > 0) && <Menu.Separator />}
                <Menu.Section title={section.title}>
                  {section.items.map((item) => (
                    <Menu.Item key={item.id} id={item.id} variant={item.variant} onAction={choose(item.onAction)}>
                      {item.label}
                    </Menu.Item>
                  ))}
                </Menu.Section>
              </Fragment>
            ))}
          </Menu.List>
        </Menu.Popup>
      </Menu.Root>
      {save && (
        <Text as="span" role="status" className="pb-sr">
          {save.said}
        </Text>
      )}
    </>
  );
}
