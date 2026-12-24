import type { CommentView, PostView } from '@feddit-core/schema/views';

/** The id of the post or comment a page is about, or null for a deleted or removed one: its page says nothing of it, to staff neither. */
export const liveApId = (view: Pick<PostView | CommentView, 'apId' | 'deleted' | 'removed'>): string | null =>
  view.deleted || view.removed ? null : view.apId;

/**
 * The page's link to its ActivityPub object, ours or on its own server, for the head. Mastodon and
 * Misskey follow it when the page's address is searched for there, and Mastodon takes the object
 * only if its id is this very address.
 */
export const alternateLinks = (apId: string | null | undefined) =>
  apId ? [{ rel: 'alternate', type: 'application/activity+json', href: apId }] : [];
