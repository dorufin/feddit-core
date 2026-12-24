import { useId, type ReactNode } from 'react';
import type { ButtonProps } from './button.tsx';
import { CopyLinkIcon, LayersPlusIcon, ShareIcon } from './icons.tsx';
import { Menu } from './menu.tsx';
import { canShareNatively } from './share-link.ts';

/** One way to share: its words and what it does, run within the press that chose it. */
export interface ShareChoice {
  label: string;
  run: () => void;
}

/** What a page or a row offers to share of one post or comment. A new way to share is a field here and an item in ShareItems. */
export interface ShareChoices {
  /** "Copy post link", "Copy link to comment". */
  copy: ShareChoice;
  /** "Cross-post": Create post, filled in from this post. A link, for whoever may post. */
  cross?: { label: string; href: string };
  /** "Share via…", the browser's own share sheet: shown only where there is one. */
  via: ShareChoice;
}

/**
 * The items to share something, for any menu that has them: the Share button's, a comment's, and a row's More menu in
 * Compact on a phone. Each runs as it is pressed, not once the menu has closed: a browser may refuse to open its share
 * sheet later than the press. Only inside a menu that opens in the browser, since the server has no share sheet to ask for.
 */
export function ShareItems({ copy, cross, via }: Partial<ShareChoices>) {
  return (
    <>
      {copy && (
        <Menu.Item id="copy" icon={<CopyLinkIcon />} textValue={copy.label} onAction={copy.run}>
          {copy.label}
        </Menu.Item>
      )}
      {cross && (
        // Mux's Menu.Item is an anchor with an `href`, which its types leave out (feed-row-actions.tsx PostSourceItem).
        <Menu.Item id="cross" icon={<LayersPlusIcon />} textValue={cross.label} {...{ href: cross.href }}>
          {cross.label}
        </Menu.Item>
      )}
      {via && canShareNatively() && (
        <Menu.Item id="share" icon={<ShareIcon />} textValue={via.label} onAction={via.run}>
          {via.label}
        </Menu.Item>
      )}
    </>
  );
}

/**
 * The Share button of a post or a comment, in a row or on its page, and the menu it opens. The menu is drawn once it
 * opens; closed, a row holds the button alone. Mux gives focus back to the button after a choice. It needs scripts:
 * `disabled` until the page has hydrated, and the page's stylesheet hides `className` without them (the menu's own box,
 * so a hidden Share leaves no gap in its row).
 */
export function ShareMenu({
  label,
  name,
  choices,
  variant,
  disabled,
  pending,
  className,
  triggerClassName,
  children,
}: {
  /** The button's name, "Share": its words may be hidden. */
  label: string;
  /** The menu's name, with what it shares: "Share <title>". */
  name: string;
  choices: ShareChoices;
  variant: ButtonProps['variant'];
  disabled?: boolean;
  /** A share sheet is open. */
  pending?: boolean;
  className: string;
  triggerClassName: string;
  /** The button's words, in the element its row hides on a phone. */
  children: ReactNode;
}) {
  const nameId = useId();
  return (
    <Menu.Root className={className}>
      <Menu.Trigger variant={variant} size="sm" className={triggerClassName} aria-label={label} disabled={disabled} pending={pending}>
        <ShareIcon />
        {children}
      </Menu.Trigger>
      <Menu.Popup>
        {/* Mux names a menu after its button, over an aria-label: by an element instead, so it says which post it shares. */}
        <span id={nameId} hidden>
          {name}
        </span>
        <Menu.List aria-labelledby={nameId}>
          <ShareItems {...choices} />
        </Menu.List>
      </Menu.Popup>
    </Menu.Root>
  );
}
