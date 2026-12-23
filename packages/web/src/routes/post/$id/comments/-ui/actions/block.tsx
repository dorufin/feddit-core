import { BlockAction } from '../../../../../settings/blocks/-ui/block-action.tsx';
import type { ContentActionProps } from '../../../../../-actions/props.ts';
import { blockable } from '../../../../-ui/actions/menu-actions.ts';

/** Block the comment's author, as a plain form for a browser without scripts (the row's menu has it with them). Hidden where `blockable` says. */
export function CommentBlock(props: ContentActionProps) {
  if (!blockable(props)) return null;
  return <BlockAction kind="person" size="xs" target={props.author.id} back={props.back} />;
}
