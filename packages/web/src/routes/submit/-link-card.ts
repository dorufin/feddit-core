import { attempt } from '@feddit-core/core/identity/throttle';
import { fetchLinkPreview } from '@feddit-core/core/links/preview';
import { isImageContentType } from '@feddit-core/core/media/image-src';
import type { ActingPrincipal } from '@feddit-core/schema/authz';
import type { MarkdownRenderer } from '../../server/markdown.ts';
import type { LinkCardData } from './-types.ts';

// What a link's card shows while the post is written (server only): the same fetch, policy and limit as the post's own
// preview (-submit.ts), read once for each address by the page (-ui/link-card.ts).

export interface CardDeps {
  /** Counts it against the link previews this person and address may ask for; false when over. */
  throttle(principal: ActingPrincipal, ip: string | null): Promise<boolean>;
  preview: typeof fetchLinkPreview;
  /** Where a page may load a picture from: the image proxy for a remote one. */
  image: MarkdownRenderer['image'];
}

export const cardDeps: Omit<CardDeps, 'image'> = {
  throttle: async (principal, ip) => (await attempt('link-preview', { ip, id: principal.actorId })).allowed,
  preview: fetchLinkPreview,
};

/**
 * The page's title and picture. Both null when previews are off, the person is over the limit or may not post, or the
 * page says nothing or cannot be read: the card is then the address alone, and the post is judged as it always was.
 */
export async function readLinkCard(
  { principal, ip }: { principal: ActingPrincipal; ip: string | null },
  url: string,
  deps: CardDeps,
): Promise<LinkCardData> {
  const nothing = { title: null, picture: null };
  if (!(await deps.throttle(principal, ip))) return nothing;
  const preview = await deps.preview(principal, url);
  if (!preview.ok) return nothing;
  // A link straight to a picture is shown as that picture, as the post will be.
  return { title: preview.title, picture: deps.image(isImageContentType(preview.urlContentType) ? url : preview.thumbnailUrl) };
}
