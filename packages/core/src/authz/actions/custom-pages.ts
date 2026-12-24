import type { Uuid } from '@feddit-core/schema/ids';
import { allow, type PolicyRequest } from '../policy.ts';
import { denyUnlessAdmin } from './settings.ts';

// Custom pages (custom-pages/write.ts): an admin with two-factor on, as for every other page and setting. Whether the
// page exists, its address is free and the version is the latest is the write's to say, under its lock.

type CustomPageSubject = { id: Uuid };

const adminOnly = async ({ principal, db, lock }: PolicyRequest<CustomPageSubject>) =>
  (await denyUnlessAdmin(principal, db, lock)) ?? allow({ kind: 'site-admin', actorId: principal.actorId });

export const policies = {
  'custom_page.save': adminOnly,
  'custom_page.publish': adminOnly,
  'custom_page.unpublish': adminOnly,
  'custom_page.delete': adminOnly,
};
