import type { ContentActionProps } from '../../-actions/props.ts';

/** Whether a post or comment has Report for its viewer: not one's own content, nor content already removed or deleted. */
export const reportable = ({ author, viewer, removed, deleted }: Pick<ContentActionProps, 'author' | 'viewer' | 'removed' | 'deleted'>) =>
  viewer.actorId !== author.id && !removed && !deleted;
