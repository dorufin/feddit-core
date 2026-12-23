import type { ActorRef } from '@feddit-core/schema/views';
import { avatarKey } from './avatar.tsx';
import { ActorName } from './handle.tsx';
import { Link } from './link.tsx';
import { NameCard, type NameCardTarget } from './name-card.tsx';
import { RowAvatar } from './row-avatar.tsx';

/** An avatar as the page resolved it, through the proxy rule: its address (null shows the initial) and the initial. */
export interface ResolvedAvatar {
  src: string | null;
  initial: string;
}

/**
 * Who posted, in a post's byline and in its aside: their avatar and their name with their site (ActorName) in one link
 * to their profile, which opens their hover card where the page has cards. `card` is the post the card is opened from.
 */
export function AuthorLink({
  author,
  href,
  avatar,
  card,
}: {
  author: Pick<ActorRef, 'name' | 'displayName' | 'handle'>;
  href: string;
  avatar: ResolvedAvatar;
  card?: Pick<Extract<NameCardTarget, { kind: 'person' }>, 'post' | 'community' | 'moderator'>;
}) {
  return (
    <NameCard target={{ kind: 'person', handle: author.handle, ...card }}>
      <Link className="pb-post__author pb-link-muted" href={href}>
        <RowAvatar src={avatar.src} initial={avatar.initial} colourKey={avatarKey('@', author.handle)} />
        <ActorName actor={author} />
      </Link>
    </NameCard>
  );
}
