import type { PostView } from '@feddit-core/schema/views';
import type { ContentActionProps } from '../../../-actions/props.ts';
import { reportable } from '../../../report/-ui/reportable.ts';
import { isWithheld } from '../../-withheld.ts';

// Which of Save, Report, Block, Edit and Delete a signed-in viewer has on the post: the header's More menu
// (post-menu.tsx) and the forms that stand in for it without scripts read the same rules. Open at source, before them,
// is any reader's (sourceOf), as in a feed row's menu.

export type PostMenuAction = 'edit' | 'delete' | 'save' | 'report' | 'block';

/** The author's own Edit and Delete: on their live post (a deleted one has Restore under it instead, a removed one nothing). */
export const ownable = ({ author, viewer, removed, deleted }: Pick<ContentActionProps, 'author' | 'viewer' | 'removed' | 'deleted'>) =>
  author.id === viewer.actorId && !removed && !deleted;

/** Save, or Unsave: hidden on a withheld post (deleted, or removed for this viewer) unless it is saved, so a save can still be dropped. */
export const savable = (post: Pick<PostView, 'saved'>, withheld: boolean) => !withheld || post.saved === true;

/** Block the author of a post or comment: not one's own, a deleted one, or one whose author the page withholds (no one to block). */
export const blockable = ({ author, viewer, deleted }: Pick<ContentActionProps, 'author' | 'viewer' | 'deleted'>) =>
  author.id !== viewer.actorId && !deleted && !isWithheld(author) && author.kind !== 'Group';

/**
 * Where Open at source goes: a post's address on its own server, when its author is on another one and the post is
 * shown to this reader; else null.
 */
export const sourceOf = (post: Pick<PostView, 'apId' | 'author'>, withheld: boolean): string | null =>
  !withheld && !post.author.local && /^https?:\/\//.test(post.apId) ? post.apId : null;

/** The viewer's actions, in the menu's order. */
export function postMenuActions(post: Pick<PostView, 'saved'>, props: ContentActionProps, withheld: boolean): PostMenuAction[] {
  const shown: PostMenuAction[] = [];
  if (savable(post, withheld)) shown.push('save');
  if (reportable(props)) shown.push('report');
  if (blockable(props)) shown.push('block');
  if (ownable(props)) shown.push('edit', 'delete');
  return shown;
}
