import type { ActorRef } from '@feddit-core/schema/views';
import { avatarKey } from './avatar.tsx';
import { ActorName } from './handle.tsx';
import { Link } from './link.tsx';
import { NameCard } from './name-card.tsx';
import { RowAvatar } from './row-avatar.tsx';

/**
 * The community that leads a meta line (a post row's, a comment row's, a post's byline): its picture and its name with
 * its site (ActorName) in one link, which opens its hover card, where the address is.
 */
export function CommunityLink({
  community,
  href,
  avatarSrc,
  initial,
}: {
  community: Pick<ActorRef, 'name' | 'displayName' | 'handle'>;
  href: string;
  /** The picture, resolved by the page through the proxy rule; null shows the initial. */
  avatarSrc: string | null;
  initial: string;
}) {
  return (
    <NameCard target={{ kind: 'community', handle: community.handle }}>
      <Link className="pb-post__community pb-link-quiet" href={href}>
        <RowAvatar src={avatarSrc} initial={initial} colourKey={avatarKey('!', community.handle)} />
        <ActorName actor={community} />
      </Link>
    </NameCard>
  );
}
