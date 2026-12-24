import { check, integer, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { actors } from '../db/tables/actors.ts';

/**
 * Unused: a community's rules are part of its description. The table stays for one release, because the version before
 * this one still reads it while a deploy is under way and after a rollback; the next release drops it.
 */
export const communityRules = pgTable(
  'community_rules',
  {
    communityId: uuid('community_id')
      .notNull()
      .references(() => actors.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    title: text('title').notNull(),
    bodyMd: text('body_md'),
    bodyHtml: text('body_html'),
  },
  (t) => [primaryKey({ columns: [t.communityId, t.position] }), check('community_rules_position', sql`${t.position} >= 1`)],
);
