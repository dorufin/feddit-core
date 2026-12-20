import { IconButton } from './icon-button.tsx';
import { BookmarkIcon, CopyLinkIcon, EllipsisIcon } from './icons.tsx';
import { Menu } from './menu.tsx';
import { Text } from './text.tsx';

export interface FeedRowActionsLabels {
  /** The trigger's name, for one post: "More actions for <title>". */
  more: string;
  /** The list's name: "Post actions". */
  list: string;
  copy: string;
}

/**
 * The menu's Save or Unsave (saves lane): its label for the post's state, and a save on its way disables it.
 * `form` is the same choice as a plain form (its action, its fields, and its name with the post's title),
 * for while the menu cannot open.
 */
export interface FeedRowSave {
  label: string;
  onSave: () => void;
  pending?: boolean;
  form?: { action: string; fields: Readonly<Record<string, string>>; label: string };
}

/**
 * The end of a feed row's action row (PostRow's `actions`): a menu of more actions, Save or Unsave (when
 * `save` is given) and Copy link (Commons' post menu; Hide and Report wait for their own branches), and a polite status that
 * says what Share or Copy link did ("Link copied"), beside the controls that did it. The status is
 * always in the page, so a change to it is read out. The trigger needs scripts: disabled until the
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
          <Menu.Trigger iconOnly size="sm" aria-label={labels.more} disabled={disabled}>
            <EllipsisIcon />
          </Menu.Trigger>
          <Menu.Popup placement="bottom-end">
            <Menu.List aria-label={labels.list}>
              {save && (
                <Menu.Item id="save" textValue={save.label} onAction={save.onSave} disabled={save.pending}>
                  <span className="pb-feed-menu__choice">
                    <BookmarkIcon className="pb-feed-menu__choice-icon" />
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
    </>
  );
}
