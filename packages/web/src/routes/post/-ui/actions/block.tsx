import { BlockAction } from '../../../settings/blocks/-ui/block-action.tsx';
import type { ContentActionProps } from '../../../-actions/props.ts';
import { blockable } from './menu-actions.ts';

/** Block the post's author, as a plain form for a browser without scripts (post-menu.tsx has it with them). Hidden where `blockable` says. */
export function PostBlock(props: ContentActionProps) {
  if (!blockable(props)) return null;
  return <BlockAction kind="person" target={props.author.id} back={props.back} />;
}
