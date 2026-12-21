import { BlockAction } from '../../../settings/blocks/-ui/block-action.tsx';
import type { CommunityActionProps } from '../../../-actions/props.ts';

/** Block the community as a plain form: what the header's menu does, for a browser without scripts (community-menu.tsx). */
export function CommunityBlock({ community, back }: CommunityActionProps) {
  return <BlockAction kind="community" target={community.id} back={back} look="button" />;
}
