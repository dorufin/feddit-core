import type { ActorRef } from '@feddit-core/schema/views';
import { avatarKey } from './avatar.tsx';
import { CommunityName, Handle } from './handle.tsx';
import { Link } from './link.tsx';
import { NameCard } from './name-card.tsx';
import { RowAvatar } from './row-avatar.tsx';

/**
 * The community that leads a meta line (a post row's, a comment row's, a post's byline): its picture and its name in one
 * link, which opens its hover card, where the address is. `address` names it by its address instead, as a post's own
 * page does.
 */
export function CommunityLink({
  community,
  href,
  avatarSrc,
  initial,
  address = false,
}: {
  community: Pick<ActorRef, 'name' | 'displayName' | 'handle'>;
  href: string;
  /** The picture, resolved by the page through the proxy rule; null shows the initial. */
  avatarSrc: string | null;
  initial: string;
  address?: boolean;
}) {
  return (
    <NameCard target={{ kind: 'community', handle: community.handle }}>
      <Link className="pb-post__community pb-link-quiet" href={href}>
        <RowAvatar src={avatarSrc} initial={initial} colourKey={avatarKey('!', community.handle)} />
        {address ? <Handle prefix="!" handle={community.handle} /> : <CommunityName community={community} />}
      </Link>
    </NameCard>
  );
}
