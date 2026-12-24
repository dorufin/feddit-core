import { Badge as MuxBadge, type BadgeProps as MuxBadgeProps } from '@muxui/react';
import type { ReactNode } from 'react';

export interface BadgeLabels {
  admin: string;
  moderator: string;
  /** The post's author, on their own comments. */
  op: string;
}

/** A role mark whose text comes from `labels`. */
export type BadgeRole = 'admin' | 'moderator' | 'op';

/** The colour of a badge: Mux's own tones (`danger` is its `error`), and a hue for each role and `bot` (badge.css). */
export type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'admin' | 'moderator' | 'op' | 'bot';

/** Named marks with a fixed tone, so every page colours the same state alike. */
export type BadgeKind =
  BadgeRole | 'bot' | 'you' | 'pinned' | 'locked' | 'nsfw' | 'nsfl' | 'removed' | 'deleted' | 'pending' | 'restricted' | 'private';

export const badgeTones: Record<BadgeKind, BadgeTone> = {
  admin: 'admin',
  moderator: 'moderator',
  op: 'op',
  bot: 'bot',
  you: 'op',
  pinned: 'brand',
  locked: 'neutral',
  nsfw: 'danger',
  nsfl: 'danger',
  removed: 'warning',
  deleted: 'neutral',
  pending: 'warning',
  restricted: 'neutral',
  private: 'neutral',
};

/** Mux's tone for each of ours. Mux has none for a role: those are neutral, coloured by a class (badge.css). */
const muxTones: Record<BadgeTone, NonNullable<MuxBadgeProps['tone']>> = {
  neutral: 'neutral',
  brand: 'brand',
  success: 'success',
  warning: 'warning',
  danger: 'error',
  admin: 'neutral',
  moderator: 'neutral',
  op: 'neutral',
  bot: 'neutral',
};
const roleTones: ReadonlySet<BadgeTone> = new Set<BadgeTone>(['admin', 'moderator', 'op', 'bot']);

export type BadgeProps = Omit<MuxBadgeProps, 'children' | 'tone' | 'variant' | 'icon'> &
  (
    | { kind: BadgeRole; labels: BadgeLabels; tone?: never; children?: never }
    | { kind?: BadgeKind; tone?: BadgeTone; labels?: never; children: ReactNode }
  );

/**
 * Mux UI's soft Badge, a static label: a role beside a name (`<Badge kind="moderator" labels={labels} />`), a post or
 * community state (`<Badge kind="nsfw">NSFW</Badge>`), or a status (`<Badge tone="success">On</Badge>`).
 * `tone` wins over the kind's own tone. Not interactive, and it takes no role; for a count that needs
 * more words, pass `label`, which is read in place of the text.
 */
export function Badge({ kind, tone, labels, children, className, ...rest }: BadgeProps) {
  const resolved = tone ?? (kind ? badgeTones[kind] : 'neutral');
  const text = labels && (kind === 'admin' || kind === 'moderator' || kind === 'op') ? labels[kind] : children;
  const classes = [roleTones.has(resolved) && `pb-badge--${resolved}`, className].filter(Boolean).join(' ');
  return (
    <MuxBadge {...rest} variant="soft" tone={muxTones[resolved]} className={classes || undefined}>
      {text}
    </MuxBadge>
  );
}
