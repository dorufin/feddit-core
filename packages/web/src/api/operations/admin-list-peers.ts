import { listPeers } from '@feddit-core/core/peers/read';
import { PeerList } from '@feddit-core/schema/api/admin-peers';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { peer } from './_admin-peers.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/admin/peers',
  scope: 'admin:read',
  summary: 'Every server this one knows of, with its people, health and controls.',
  response: PeerList,
  handle: async ({ caller }) => {
    const { peers, trusted } = unwrap(await listPeers(caller.principal));
    return { items: peers.map((row) => peer(row, trusted)) };
  },
});
