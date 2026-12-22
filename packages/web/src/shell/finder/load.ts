import { followedListed } from '@feddit-core/core/directory/followed';
import { maxSearchLength, type DirectoryQuery } from '@feddit-core/core/directory/input';
import { listCommunities } from '@feddit-core/core/directory/read';
import { parseLookup } from '@feddit-core/core/resolve/parse';
import type { ActorRef } from '@feddit-core/schema/views';
import { avatarInitial } from '@feddit-core/ui/components/avatar-initial.ts';
import { createServerFn } from '@tanstack/react-start';
import { type } from 'arktype';
import { pageSession } from '../../server/auth.ts';
import { input } from '../../server/input.ts';
import { createMarkdownRenderer } from '../../server/markdown.ts';
import { communityLabel } from '../community-label.ts';

// What the header's finder asks while someone types: the community directory's own search, unchanged (its
// discoverable, removal, blocked-host and age rules apply as they do on /communities), first page only, and the
// viewer's own communities that the same rules list them (core directory/followed.ts, which also leaves out what the
// viewer blocked), whatever page they fall on. A GET that reads and writes nothing, and asks no other server: no
// search history, no count, no event.

/**
 * A community the finder may list, with the initial its avatar draws (made here, on the server: avatar-initial.ts) and
 * where its picture loads from, null for none: this instance's own address or the signed media proxy's, never the
 * stored one (as the sidebar's, shell/data.ts).
 */
export interface FoundCommunity {
  actor: ActorRef;
  follow: 'none' | 'pending' | 'accepted';
  initial: string;
  iconSrc: string | null;
}

export interface FinderAnswer {
  /** The directory's first page for the text; none for a handle or an address, which is the lookup row's. */
  rows: FoundCommunity[];
  /** The viewer's own communities the server lists them now (all of them for a handle, which the finder matches). */
  followed: (FoundCommunity & { follow: 'pending' | 'accepted' })[];
}

export const findCommunities = createServerFn({ method: 'GET' })
  .validator(input(type({ q: `string <= ${maxSearchLength}` })))
  .handler(async ({ data }): Promise<FinderAnswer> => {
    const session = await pageSession();
    // A leading "!" is a community handle's sigil, not part of its name: "!tea" searches for tea.
    const q = data.q.trim().replace(/^!/, '');
    const viewer = session
      ? { actorId: session.view.actorId, siteRole: session.view.siteRole, declared: session.view.ageDeclaredAt !== null }
      : null;
    // The directory's defaults (all servers, most joined first, NSFW hidden as there).
    const query: DirectoryQuery = { scope: 'all', sort: 'subscribers', nsfw: 'hide', q, page: 1 };
    const lookup = q !== '' && parseLookup(q) !== null;
    const [rows, followed] = await Promise.all([
      lookup ? [] : listCommunities(query, viewer).then((found) => found.rows),
      viewer ? followedListed(query, viewer) : [],
    ]);
    const renderer = [...rows, ...followed].some(({ iconUrl }) => iconUrl) ? await createMarkdownRenderer() : null;
    // Field by field, so the stored address and the rest of a directory row stay on the server.
    const found = <F extends FoundCommunity['follow']>({
      actor,
      follow,
      iconUrl,
    }: {
      actor: ActorRef;
      follow: F;
      iconUrl: string | null;
    }) => ({
      actor,
      follow,
      initial: avatarInitial(communityLabel(actor), '?'),
      iconSrc: renderer?.image(iconUrl, { kind: 'actor', id: actor.id, apId: actor.apId }, { avatar: true }) ?? null,
    });
    return { rows: rows.map((row) => found(row)), followed: followed.map((community) => found(community)) };
  });
