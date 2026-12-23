import { siteImageTypes } from '@feddit-core/schema/site-images';
import { sql } from 'drizzle-orm';
import { check, pgTable, text } from 'drizzle-orm/pg-core';
import { bytea, createdAt, enumCheck } from '../db/columns.ts';

/** The bytes of the site's logo, dark logo and favicon, by their SHA-256. Which slot uses which is the `site.images` setting (site-images.ts); a row no slot uses is deleted. */
export const siteImageFiles = pgTable(
  'site_image_files',
  {
    hash: text('hash').primaryKey(),
    mimeType: text('mime_type', { enum: siteImageTypes }).notNull(),
    bytes: bytea('bytes').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('site_image_files_hash', sql`${t.hash} ~ '^[0-9a-f]{64}$'`),
    enumCheck('site_image_files_mime_type', t.mimeType, siteImageTypes),
  ],
);
