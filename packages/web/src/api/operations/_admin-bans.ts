import type { SiteBanRow } from '@feddit-core/core/bans/read';
import type { SiteBan } from '@feddit-core/schema/api/admin-bans';
import { personRef } from './_admin-refs.ts';

export const siteBan = (row: SiteBanRow, host: string): typeof SiteBan.infer => ({
  person: personRef(row.person, host),
  reason: row.reason,
  bannedBy: row.bannedBy && personRef(row.bannedBy, host),
  source: row.source,
  removeContent: row.removeContent,
  createdAt: row.createdAt,
  expiresAt: row.expiresAt,
});
