import { addToBlocklist } from '@feddit-core/core/mediascan/list';
import { mediaOverview } from '@feddit-core/core/mediascan/overview';
import { BlocklistAdded, BlocklistAddBody } from '@feddit-core/schema/api/admin-media';
import { defineOperation } from '../operation.ts';
import { refuse, unwrap } from '../problem.ts';
import { blockedHash } from './_admin-media.ts';

export const operation = defineOperation({
  method: 'POST',
  path: '/admin/media/blocklist',
  scope: 'admin:media',
  summary: 'Block an image by its SHA-256; stored copies are quarantined at once and later uploads are caught.',
  body: BlocklistAddBody,
  status: 201,
  response: BlocklistAdded,
  handle: async ({ caller, body }) => {
    const added = unwrap(
      await addToBlocklist(caller.principal, { value: body.sha256, category: body.category, reason: body.reason?.trim() || null }),
    );
    const row = unwrap(await mediaOverview(caller.principal)).hashes.find((hash) => hash.id === added.entryId);
    if (!row) refuse('target.not_found');
    return { entry: blockedHash(row), quarantined: added.quarantined };
  },
});
