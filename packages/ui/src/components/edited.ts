import type { PostView } from '@feddit-core/schema/views';

/** How soon after posting an edit is still a quick fix, which the site does not mark as an edit. */
export const QUICK_FIX_MS = 3 * 60_000;

/** When a post or a comment was edited, as the site shows it: null for one never edited, or only with a quick fix. */
export const shownEdit = ({ publishedAt, editedAt }: Pick<PostView, 'publishedAt' | 'editedAt'>): string | null =>
  editedAt !== null && Date.parse(editedAt) - Date.parse(publishedAt) > QUICK_FIX_MS ? editedAt : null;
