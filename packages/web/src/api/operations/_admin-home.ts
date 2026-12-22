import type { AddList } from '@feddit-core/core/home/adds';
import { readAdd } from '@feddit-core/core/home/adds';
import { readAdminCommunity, type AdminCommunity as Row } from '@feddit-core/core/home/read';
import { localHandles } from '@feddit-core/core/identity/handles';
import type { AdminCommunity, HomeAdd } from '@feddit-core/schema/api/admin-home';
import type { ActingPrincipal } from '@feddit-core/schema/authz';
import type { Uuid } from '@feddit-core/schema/ids';
import { describeRefusal, RefusalReason } from '@feddit-core/schema/refusal';
import { refuse, unwrap } from '../problem.ts';
import { communityRef, localHandle } from './_admin-refs.ts';

export const adminCommunity = (row: Row, host: string): AdminCommunity => ({
  ...communityRef(row.actor, host),
  onHome: row.onHome,
  members: row.members,
  lastPostAt: row.lastPostAt,
  joinedBySite: row.joinedBySite,
  askedAt: row.askedAt,
  removed: row.removed,
  removal: row.removal && { ...row.removal, by: localHandle(row.removal.by, host) },
});

/** The community as the list has it now, after a change to it. */
export async function communityNow(principal: ActingPrincipal, id: Uuid): Promise<AdminCommunity> {
  const { community } = unwrap(await readAdminCommunity(principal, id));
  if (!community) return refuse('target.not_found');
  return adminCommunity(community, (await localHandles()).host);
}

export const homeAdd = (add: AddList, host: string): typeof HomeAdd.infer => ({
  id: add.id,
  createdAt: add.createdAt,
  finishedAt: add.finishedAt,
  total: add.lines.length,
  done: add.lines.filter(({ state }) => state !== 'queued' && state !== 'looking').length,
  lines: add.lines.map(({ address, state, reason, community }) => ({
    address,
    state,
    reason,
    detail: RefusalReason.allows(reason) ? describeRefusal(reason) : null,
    community: community && communityRef(community, host),
  })),
});

export async function addNow(principal: ActingPrincipal, id: Uuid): Promise<typeof HomeAdd.infer> {
  const { add } = unwrap(await readAdd(principal, id));
  if (!add) return refuse('target.not_found');
  return homeAdd(add, (await localHandles()).host);
}
