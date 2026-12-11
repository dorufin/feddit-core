import { mediaOverview } from '@feddit-core/core/mediascan/overview';
import { QuarantineList } from '@feddit-core/schema/api/admin-media';
import { defineOperation } from '../operation.ts';
import { unwrap } from '../problem.ts';
import { mediaPerson } from './_admin-media.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/admin/media/quarantine',
  scope: 'admin:read',
  summary: 'The quarantined images waiting for a decision, newest first: facts about each, never the image.',
  response: QuarantineList,
  handle: async ({ caller }) => ({
    items: unwrap(await mediaOverview(caller.principal)).quarantine.map((row) => ({
      mediaId: row.mediaId,
      evidenceId: row.evidenceId,
      sha256: row.sha256,
      mimeType: row.mimeType,
      byteSize: row.byteSize,
      uploader: mediaPerson(row.uploader),
      source: row.source,
      classification: row.classification,
      matchType: row.matchType,
      uploadedAt: row.uploadedAt,
      quarantinedAt: row.quarantinedAt,
      livePosts: row.livePosts,
      holdAuthority: row.holdAuthority,
      holdReference: row.holdReference,
      holdUntil: row.holdUntil,
      bytesHeld: row.bytesHeld,
      blocksAt: row.blocksAt,
    })),
  }),
});
