import { readRemoval } from '@feddit-core/core/communities/removal';
import { localHandles } from '@feddit-core/core/identity/handles';
import type { ActorRef } from '@feddit-core/schema/views';
import { setResponseHeader, setResponseStatus } from '@tanstack/react-start/server';
import { principalOf, type pageSession } from '../../server/auth.ts';

/** What stands in place of a removed community's page and of its posts' and comments' pages (-ui/removed.tsx). */
export type RemovedData = {
  kind: 'removed';
  /** For a site admin with two-factor alone: which community it was, who removed it, when and why. Null for anyone else. */
  details: {
    community: Pick<ActorRef, 'local' | 'name' | 'handle'>;
    /** The full handle, name@home, without the `!`. */
    address: string;
    by: string | null;
    at: string;
    reason: string | null;
  } | null;
};

/**
 * The removed page's data for the community, or for the one a post is in; null when it is not removed.
 * It answers 410 and noindex. A peer that asks for the community's document never gets this page: it is
 * told 404 (federation's http.ts), since it reads a 410 as deleted for good.
 */
export async function removedData(
  of: Parameters<typeof readRemoval>[0],
  session: Awaited<ReturnType<typeof pageSession>>,
): Promise<RemovedData | null> {
  const removal = await readRemoval(of, session && principalOf(session.view));
  if (!removal) return null;
  setResponseStatus(410);
  setResponseHeader('x-robots-tag', 'noindex');
  if (!removal.details) return { kind: 'removed', details: null };
  const { community, by, at, reason } = removal.details;
  return {
    kind: 'removed',
    details: {
      community: { local: community.local, name: community.name, handle: community.handle },
      address: community.local ? `${community.name}@${(await localHandles()).host}` : community.handle,
      by,
      at,
      reason,
    },
  };
}
