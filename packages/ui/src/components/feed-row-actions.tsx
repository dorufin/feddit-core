import { Fragment, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { CommentMenuSection } from './comment-thread.tsx';
import { IconButton } from './icon-button.tsx';
import { BanIcon, BookmarkIcon, CopyLinkIcon, EllipsisIcon, FlagIcon, SettingsIcon, ShareIcon, UserXIcon } from './icons.tsx';
import { Menu } from './menu.tsx';
import { markConfirm, type SaveMark } from './save-confirm.ts';
import { Text } from './text.tsx';

export interface FeedRowActionsLabels {
  /** The trigger's name, for one post: "More actions for <title>". */
  more: string;
  /** The list's name: "Post actions". */
  list: string;
  copy: string;
}

/**
 * The menu's Save (saves lane): Save with the outline bookmark, or once saved Saved with the filled one, named for
 * what a choice does ("Saved, Unsave"). A save on its way disables it and makes the trigger busy; then `mark`
 * shows on the trigger for a moment and `said` is the polite status (save-confirm.ts). `form` is the same choice
 * as a plain form (its action, its fields, and its name with the post's title), for while the menu cannot open.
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

function Choice({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <span className="pb-feed-menu__choice">
      {icon}
      <span className="pb-feed-menu__choice-label">{label}</span>
    </span>
  );
}

/** The trigger's ellipsis, or the bookmark for a moment after a save (filled once saved). */
export function MoreTriggerIcon({ mark }: { mark: SaveMark | undefined }) {
  return mark ? <BookmarkIcon fill={mark.saved ? 'currentColor' : 'none'} /> : <EllipsisIcon />;
}

/**
 * A row's menu of more actions (PostRow's and CommentRow's `corner`), and a profile's or a community's (`size` md), in the post page's
 * More menu's order and look: Save (when `save` is given), Copy link, Share (when given: Compact on a phone, whose row
 * has none), Settings (one's own profile), Report and Block (each when given; the web app decides who has them; `blocks` picks Block's glyph, a name card's), then
 * the page's `sections`, each apart under its title (a moderator's tools). Choosing an item closes the menu, gives
 * focus back to the trigger, and only then runs the item, so a dialog it opens gives focus back to the trigger too. `busy` (a report dialog on its way, a block in flight) makes
 * the trigger busy as a save does. Beside it a polite status says what Share or Copy link did ("Link copied"), and
 * Save's own, for screen readers only, as the trigger shows what it did (the post page's More menu answers alike).
 * The statuses are always in the page, so a change to them is read out. The trigger needs scripts: disabled until
 * the page has hydrated. Until then, and with scripts off, a `save` with a `form` takes the trigger's place as a
 * one-button form (a bookmark named by the post), so the row can still be saved. Both are Mux's small icon-only
 * buttons, Share's size.
 */
export function FeedRowActions({
  labels,
  onCopy,
  status,
  disabled,
  save,
  share,
  settings,
  report,
  block,
  blocks = 'person',
  sections = [],
  busy,
  size = 'sm',
  onOpen,
  triggerRef,
}: {
  labels: FeedRowActionsLabels;
  onCopy: () => void;
  status: string;
  disabled?: boolean;
  save?: FeedRowSave;
  share?: FeedRowChoice;
  settings?: FeedRowChoice;
  report?: FeedRowChoice;
  block?: FeedRowChoice;
  blocks?: 'person' | 'community';
  sections?: readonly CommentMenuSection[];
  busy?: boolean;
  size?: 'sm' | 'md';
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
  const form = disabled ? save?.form : undefined;
  const pending = save?.pending || busy;
  return (
    <>
      {form && (
        <form method="post" action={form.action}>
          {Object.entries(form.fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <IconButton type="submit" size="sm" aria-label={form.label}>
            <BookmarkIcon />
          </IconButton>
        </form>
      )}
      {!form && (
        <Menu.Root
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
              {save && (
                <Menu.Item
                  id="save"
                  textValue={save.label}
                  aria-label={save.saved ? save.name : undefined}
                  onAction={choose(save.onSave)}
                  disabled={save.pending}
                >
                  <Choice
                    icon={<BookmarkIcon className="pb-feed-menu__choice-icon" fill={save.saved ? 'currentColor' : 'none'} />}
                    label={save.label}
                  />
                </Menu.Item>
              )}
              <Menu.Item id="copy" textValue={labels.copy} onAction={choose(onCopy)}>
                <Choice icon={<CopyLinkIcon className="pb-feed-menu__choice-icon" />} label={labels.copy} />
              </Menu.Item>
              {share && (
                <Menu.Item id="share" textValue={share.label} onAction={choose(share.run)}>
                  <Choice icon={<ShareIcon className="pb-feed-menu__choice-icon" />} label={share.label} />
                </Menu.Item>
              )}
              {settings && (
                <Menu.Item id="settings" textValue={settings.label} onAction={choose(settings.run)}>
                  <Choice icon={<SettingsIcon className="pb-feed-menu__choice-icon" />} label={settings.label} />
                </Menu.Item>
              )}
              {report && (
                <Menu.Item id="report" textValue={report.label} onAction={choose(report.run)}>
                  <Choice icon={<FlagIcon className="pb-feed-menu__choice-icon" />} label={report.label} />
                </Menu.Item>
              )}
              {block && (
                <Menu.Item id="block" textValue={block.label} disabled={busy} onAction={choose(block.run)}>
                  <Choice
                    icon={
                      blocks === 'person' ? (
                        <UserXIcon className="pb-feed-menu__choice-icon" />
                      ) : (
                        <BanIcon className="pb-feed-menu__choice-icon" />
                      )
                    }
                    label={block.label}
                  />
                </Menu.Item>
              )}
              {sections
                .filter((section) => section.items.length > 0)
                .map((section) => (
                  <Fragment key={section.id}>
                    <Menu.Separator />
                    <Menu.Section title={section.title}>
                      {section.items.map((item) => (
                        <Menu.Item key={item.id} id={item.id} onAction={choose(item.onAction)}>
                          {item.label}
                        </Menu.Item>
                      ))}
                    </Menu.Section>
                  </Fragment>
                ))}
            </Menu.List>
          </Menu.Popup>
        </Menu.Root>
      )}
      <Text role="status" size="sm" color="muted" className="pb-feed-row-status">
        {status}
      </Text>
      {save && (
        <Text as="span" role="status" className="pb-sr">
          {save.said}
        </Text>
      )}
    </>
  );
}
