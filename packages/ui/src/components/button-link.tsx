import { Link, type LinkProps } from '@muxui/react';
import type { ComponentType, ReactNode } from 'react';

/**
 * The Button variants the app puts on a link. `danger-neutral` and `danger-ghost` are for a destructive
 * action that is a link (a row's Remove without scripts), drawn by Mux's own Button variant styling.
 */
export type ButtonLinkVariant = 'primary' | 'neutral' | 'outline' | 'ghost' | 'danger-neutral' | 'danger-ghost';
export type ButtonLinkSize = 'md' | 'sm' | 'xs';

/** Anchor attributes, as Mux's `Link` takes them; `disabled` and `onActivate` are Mux Link's own and left out. */
type Native = Omit<LinkProps, 'href' | 'current' | 'disabled' | 'onActivate' | 'children' | 'className' | 'aria-current'>;

/** What a custom link component receives: spread it onto the router's link. */
export interface ButtonLinkLinkProps extends Native {
  to: string;
  className: string;
  'aria-current'?: 'page';
  'data-muxui-variant': ButtonLinkVariant;
  'data-muxui-size': ButtonLinkSize;
  children: ReactNode;
}

/** Any other attribute (`id`, `target`, `rel`, `aria-label`, `data-testid`) goes on the `a`. */
export interface ButtonLinkProps extends Native {
  href: string;
  /** Mux Button's variant; default `primary`. */
  variant?: ButtonLinkVariant;
  /** Mux Button's size; default `md`. */
  size?: ButtonLinkSize;
  /** The page this link leads to is the one shown. */
  'aria-current'?: 'page';
  className?: string;
  children: ReactNode;
  /**
   * The link to render. Left out, it is Mux UI's `Link`, which navigates through the router given
   * to `LocaleProvider`. Pass the app's router link (receiving `to`) to get its preloading, or an
   * `a` of your own when a click must do something else.
   */
  link?: ComponentType<ButtonLinkLinkProps>;
}

/**
 * A real link that looks exactly like a Mux `Button`. Mux's stylesheet already styles
 * `.muxui-link.muxui-button` as a button (its link rules skip `.muxui-button`), so this puts
 * Button's class and variant and size attributes on a Mux `Link`, and the look follows Mux
 * (since rc.7 such a link computes exactly as a Button, with no app CSS). It stays a link: role
 * link, followed without script, opens in a new tab on a modified click.
 */
export function ButtonLink({
  href,
  variant = 'primary',
  size = 'md',
  'aria-current': current,
  className,
  children,
  link: As,
  ...rest
}: ButtonLinkProps) {
  const classes = ['muxui-button', 'pb-button-link', className].filter(Boolean).join(' ');
  // The label wrapper Mux's Button renders, so an icon and the text share its gap and centring.
  const label = <span className="muxui-button__label">{children}</span>;
  return As ? (
    <As {...rest} to={href} className={classes} aria-current={current} data-muxui-variant={variant} data-muxui-size={size}>
      {label}
    </As>
  ) : (
    <Link {...rest} href={href} current={current === 'page'} className={classes} data-muxui-variant={variant} data-muxui-size={size}>
      {label}
    </Link>
  );
}

/** ButtonLink's props without a `link` of its own, and always a name, since an icon has none. */
export interface IconLinkProps extends Omit<ButtonLinkProps, 'link'> {
  'aria-label': string;
}

/**
 * A real link that looks exactly like a Mux `IconButton`, as ButtonLink does a Button: IconButton's class,
 * attribute and icon box on it, so Mux draws the square and sizes the icon given as `children`. As
 * IconButton, it is `ghost` unless told otherwise.
 */
export function IconLink({ variant = 'ghost', className, children, ...rest }: IconLinkProps) {
  return (
    <ButtonLink
      {...rest}
      variant={variant}
      className={['muxui-icon-button', className].filter(Boolean).join(' ')}
      data-muxui-icon-button=""
    >
      <span className="muxui-icon-button__icon" aria-hidden="true">
        {children}
      </span>
    </ButtonLink>
  );
}
