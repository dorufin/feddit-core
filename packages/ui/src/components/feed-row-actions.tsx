import { IconButton } from './icon-button.tsx';
import { BookmarkIcon, CopyLinkIcon, EllipsisIcon } from './icons.tsx';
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

/** The trigger's ellipsis, or the bookmark for a moment after a save (filled once saved). */
export function MoreTriggerIcon({ mark }: { mark: SaveMark | undefined }) {
  return mark ? <BookmarkIcon fill={mark.saved ? 'currentColor' : 'none'} /> : <EllipsisIcon />;
}

/**
 * The end of a feed row's action row (PostRow's `actions`): a menu of more actions, Save (when `save` is given)
 * and Copy link (Commons' post menu; Hide and Report wait for their own branches), a polite status that
 * says what Share or Copy link did ("Link copied"), beside the controls that did it, and Save's own, for screen
 * readers only, as the trigger shows what it did (the post page's More menu answers alike). The statuses are
 * always in the page, so a change to them is read out. The trigger needs scripts: disabled until the
 * page has hydrated. Until then, and with scripts off, a `save` with a `form` takes the trigger's place as
 * a one-button form (a bookmark named by the post), so the row can still be saved. Both are Mux's small
 * icon-only buttons, Share's size.
 */
export function FeedRowActions({
  labels,
  onCopy,
  status,
  disabled,
  save,
}: {
  labels: FeedRowActionsLabels;
  onCopy: () => void;
  status: string;
  disabled?: boolean;
  save?: FeedRowSave;
}) {
  const form = disabled ? save?.form : undefined;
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
        <Menu.Root>
          <Menu.Trigger
            iconOnly
            size="sm"
            aria-label={labels.more}
            disabled={disabled}
            pending={save?.pending}
            aria-busy={save?.pending || undefined}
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
                  onAction={save.onSave}
                  disabled={save.pending}
                >
                  <span className="pb-feed-menu__choice">
                    <BookmarkIcon className="pb-feed-menu__choice-icon" fill={save.saved ? 'currentColor' : 'none'} />
                    <span className="pb-feed-menu__choice-label">{save.label}</span>
                  </span>
                </Menu.Item>
              )}
              <Menu.Item id="copy" textValue={labels.copy} onAction={onCopy}>
                <span className="pb-feed-menu__choice">
                  <CopyLinkIcon className="pb-feed-menu__choice-icon" />
                  <span className="pb-feed-menu__choice-label">{labels.copy}</span>
                </span>
              </Menu.Item>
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
