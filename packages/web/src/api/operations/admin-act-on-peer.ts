import { listPeers } from '@feddit-core/core/peers/read';
import { updatePeerAs } from '@feddit-core/core/peers/service';
import { Peer, PeerActionBody, PeerActionParams } from '@feddit-core/schema/api/admin-peers';
import { changes, hostFrom } from '../../routes/admin/peers/-act.ts';
import { defineOperation } from '../operation.ts';
import { refuse, unwrap } from '../problem.ts';
import { peer } from './_admin-peers.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/peers/{domain}/{action}',
  scope: 'admin:peers',
  summary: "Approve or quarantine a peer's media, purge it, pause or resume its inbox, or block or unblock it, with an optional reason.",
  params: PeerActionParams,
  body: PeerActionBody,
  response: Peer,
  handle: async ({ caller, params, body }) => {
    const reason = body.reason?.trim();
    const { instanceId } = unwrap(
      await updatePeerAs(caller.principal, hostFrom(params.domain), { ...changes[params.action], ...(reason ? { reason } : {}) }),
    );
    const { peers, trusted } = unwrap(await listPeers(caller.principal));
    const row = peers.find((candidate) => candidate.instanceId === instanceId);
    if (!row) refuse('target.not_found');
    return peer(row, trusted);
  },
});
